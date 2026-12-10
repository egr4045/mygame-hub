import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearSession,
  freshAccessToken,
  loadSession,
  saveSession,
  type Session,
} from './authClient.js';
import { config, configure } from './config.js';

const session: Session = {
  accountId: 'player',
  displayName: 'Player',
  accessToken: 'old',
  refreshToken: 'refresh',
};
const defaults = { ...config };

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  saveSession(session);
});

afterEach(() => {
  clearSession();
  configure(defaults);
  vi.unstubAllGlobals();
});

describe('game session refresh', () => {
  it('shares one refresh between clients starting together', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ accessToken: 'new' }));
    vi.stubGlobal('fetch', fetch);
    expect(await Promise.all([freshAccessToken(), freshAccessToken()])).toEqual(['new', 'new']);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(loadSession()?.accessToken).toBe('new');
  });

  it.each([401, 403, 429, 503])('handles refresh status %i without discarding recoverable sessions', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status })));
    expect(await freshAccessToken()).toBeNull();
    expect(loadSession()).toEqual(status === 401 || status === 403 ? null : session);
  });

  it.each(['logout', 'switch'])('discards a response arriving after %s', async (action) => {
    let finish!: (response: Response) => void;
    vi.stubGlobal(
      'fetch',
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    const refresh = freshAccessToken();
    const next = { ...session, accountId: 'other', refreshToken: 'other-refresh' };
    if (action === 'logout') clearSession();
    else saveSession(next);
    finish(Response.json({ accessToken: 'stale' }));
    expect(await refresh).toBeNull();
    expect(loadSession()).toEqual(action === 'logout' ? null : next);
  });

  it('keeps login and logout usable when a game frame has no storage access', async () => {
    vi.stubGlobal('localStorage', undefined);
    saveSession(session);
    expect(loadSession()).toEqual(session);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ accessToken: 'new' })));
    expect(await freshAccessToken()).toBe('new');
    clearSession();
    expect(loadSession()).toBeNull();
  });

  it('routes through the hub gateway and honors standalone service overrides', () => {
    configure({ hubUrl: 'https://hub.example/' });
    expect(config.authUrl).toBe('https://hub.example');
    expect(config.orchestratorUrl).toBe('https://hub.example/orchestrator');
    configure({ hubUrl: 'https://hub.example', orchestratorUrl: 'http://localhost:8090/' });
    expect(config.orchestratorUrl).toBe('http://localhost:8090');
  });
});
