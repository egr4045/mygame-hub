import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mygame } from './client.js';
import { clearSession, saveSession, type Session } from './authClient.js';
import { useChatStore } from './state/chatStore.js';
import { useSocialStore } from './state/socialStore.js';
import { useMissedCallsStore } from './state/missedCallsStore.js';
import { useNotificationLogStore } from './state/notificationsStore.js';
import * as playtime from './statsClient.js';

const session: Session = {
  accountId: 'player',
  displayName: 'Player',
  accessToken: 'access',
  refreshToken: 'refresh',
};

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  vi.spyOn(useChatStore.getState(), 'connect').mockResolvedValue();
  vi.spyOn(useSocialStore.getState(), 'connect').mockResolvedValue();
  vi.spyOn(playtime, 'recordGameEnter').mockResolvedValue(true);
  vi.spyOn(playtime, 'startPlaytimeHeartbeat').mockImplementation(() => {});
  vi.spyOn(playtime, 'stopPlaytimeHeartbeat');
});

afterEach(() => {
  mygame.destroy();
  clearSession();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('records each game transition once and moves the heartbeat to the new game', () => {
  saveSession(session);
  mygame.init('first');
  mygame.init('first');
  mygame.init('second');
  expect(vi.mocked(playtime.recordGameEnter).mock.calls).toEqual([['first'], ['second']]);
  expect(vi.mocked(playtime.startPlaytimeHeartbeat).mock.calls).toEqual([['first'], ['second']]);
  expect(useChatStore.getState().connect).toHaveBeenCalledTimes(1);
});

it('starts services after a late login and releases the game while retaining the login on destroy', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(session)));
  mygame.init('demo');
  expect(useSocialStore.getState().connect).not.toHaveBeenCalled();
  await mygame.auth.login('Player', 'password');
  expect(useSocialStore.getState().connect).toHaveBeenCalledTimes(1);
  mygame.auth.logout();
  expect(mygame.auth.getAccount()).toBeNull();
  mygame.auth.adoptSession(session);
  expect(useSocialStore.getState().connect).toHaveBeenCalledTimes(2);
  expect(playtime.recordGameEnter).toHaveBeenCalledTimes(2);
  mygame.destroy();
  expect(mygame.gameId).toBeNull();
  expect(mygame.auth.getAccount()?.accountId).toBe('player');
});

it('keeps missed calls and notification history with their owner across account switches', () => {
  saveSession(session);
  useMissedCallsStore
    .getState()
    .addMissed({ conversationId: 'private', fromName: 'Friend', type: 'audio' });
  useNotificationLogStore
    .getState()
    .logEvent({ key: 'win', kind: 'achievement', title: 'Win', content: '', icon: '' });
  clearSession();
  saveSession({ ...session, accountId: 'other' });
  expect(useMissedCallsStore.getState().missed).toEqual([]);
  expect(useNotificationLogStore.getState().events).toEqual([]);
  saveSession(session);
  expect(useMissedCallsStore.getState().missed[0]?.conversationId).toBe('private');
  expect(useNotificationLogStore.getState().events[0]?.key).toBe('win');
});
