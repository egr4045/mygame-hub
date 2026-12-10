import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RoomEvent, Track, TrackEvent } from 'livekit-client';
import type * as LiveKit from 'livekit-client';
import type * as Auth from '../authClient.js';
import { chat } from '@mygame/protocol';
import { getCallRoom, useCallStore as media } from './callStore.js';
import { useChatStore as calls } from './chatStore.js';

const mock = vi.hoisted(() => ({
  capture: vi.fn(),
  preview: vi.fn(),
  emit: vi.fn(),
  on: vi.fn(),
  publish: vi.fn(),
}));
const camera = () => Object.assign(new EventEmitter(), {
  source: Track.Source.Camera,
  mediaStreamTrack: { label: 'Front camera', readyState: 'live', muted: false },
  stop: vi.fn(),
});
const microphone = () => Object.assign(new EventEmitter(), {
  source: Track.Source.Microphone,
  mediaStreamTrack: { label: 'USB headset', readyState: 'live', muted: false },
  stop: vi.fn(),
});
vi.mock('livekit-client', async (original) => {
  const lib = await original<typeof LiveKit>();
  return {
    ...lib,
    createLocalVideoTrack: mock.preview,
    Room: class extends EventEmitter {
      published = new Map();
      remoteParticipants = new Map();
      connect = async () => {};
      disconnect = async () => {};
      switchActiveDevice = vi.fn(async () => true);
      localParticipant = {
        identity: 'player',
        isMicrophoneEnabled: false,
        isCameraEnabled: false,
        getTrackPublication: (source: string) => this.published.get(source),
        createTracks: mock.capture,
        publishTrack: async (track: ReturnType<typeof camera>) => {
          const publication = { track, source: track.source };
          this.published.set(track.source, publication);
          if (track.source === lib.Track.Source.Microphone)
            this.localParticipant.isMicrophoneEnabled = true;
          if (track.source === lib.Track.Source.Camera)
            this.localParticipant.isCameraEnabled = true;
          mock.publish(track);
          this.emit(lib.RoomEvent.LocalTrackPublished, publication);
        },
        unpublishTrack: async (track: ReturnType<typeof camera>) => {
          const publication = this.published.get(track.source);
          this.published.delete(track.source);
          track.stop();
          this.emit(lib.RoomEvent.LocalTrackUnpublished, publication);
        },
        setMicrophoneEnabled: async (on: boolean) => {
          this.localParticipant.isMicrophoneEnabled = on;
        },
        setCameraEnabled: async (on: boolean) => {
          this.localParticipant.isCameraEnabled = on;
        },
      };
    },
  };
});
vi.mock('socket.io-client', () => ({
  io: () => ({ connected: true, on: mock.on, emit: mock.emit, close: vi.fn() }),
}));
vi.mock('../authClient.js', async (original) => ({
  ...(await original<typeof Auth>()),
  freshAccessToken: async () => 'token',
  loadSession: () => ({ accountId: 'player', displayName: 'Player' }),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const token = () => Response.json({ url: 'wss://test.invalid', token: 'test' });
beforeEach(async () => {
  for (const name of ['localStorage', 'sessionStorage']) {
    const values = new Map<string, string>();
    vi.stubGlobal(name, {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    });
  }
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: vi.fn() },
    userAgent: 'Macintosh Safari',
    maxTouchPoints: 5,
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => token()),
  );
  mock.capture.mockImplementation(async ({ video }) => [video ? camera() : microphone()]);
  await calls.getState().connect();
  calls.setState({ activeCall: { conversationId: 'one', type: 'video', status: 'ringing-in' } });
});
afterEach(() => {
  calls.getState().disconnect();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
it('answers immediately and shows local video while signaling and microphone permission are pending', async () => {
  const mic = deferred<ReturnType<typeof microphone>[]>();
  const response = deferred<Response>();
  vi.mocked(fetch).mockReturnValueOnce(response.promise);
  mock.capture.mockImplementation(({ video }) =>
    video ? Promise.resolve([camera()]) : mic.promise,
  );
  const answer = calls.getState().acceptCall('one');
  expect(mock.emit.mock.calls.some(([event]) => event === chat.C2S.callAccept)).toBe(true);
  await vi.waitFor(() => expect(media.getState().preview).toBeTruthy());
  expect(mock.publish).not.toHaveBeenCalled();
  response.resolve(token());
  await answer;
  expect(calls.getState().activeCall?.status).toBe('connected');
  expect(media.getState().inputs.mic.pending).toBe(true);
  mic.resolve([microphone()]);
  await vi.waitFor(() => expect(media.getState().microphoneLabel).toBe('USB headset'));
});
it('releases pending and late capture after hangup', async () => {
  const mic = deferred<ReturnType<typeof microphone>[]>();
  const cam = camera();
  const late = microphone();
  const response = deferred<Response>();
  vi.mocked(fetch).mockReturnValueOnce(response.promise);
  mock.capture.mockImplementation(({ video }) => (video ? Promise.resolve([cam]) : mic.promise));
  const answer = calls.getState().acceptCall('one');
  await vi.waitFor(() => expect(media.getState().preview).toBe(cam));
  calls.getState().hangup();
  expect(cam.stop).toHaveBeenCalled();
  mic.resolve([late]);
  response.resolve(token());
  await answer;
  expect(late.stop).toHaveBeenCalled();
  expect(mock.publish).not.toHaveBeenCalled();
});
it('previews the outgoing camera during ringback and publishes that same track once answered', async () => {
  const cam = camera();
  mock.preview.mockResolvedValue(cam);
  calls.getState().ring('one', 'video');
  await vi.waitFor(() => expect(media.getState().preview).toBe(cam));
  expect(mock.publish).not.toHaveBeenCalled();
  await calls.getState().acceptCall('one');
  expect(mock.publish).toHaveBeenCalledWith(cam);
  expect(mock.capture.mock.calls).toEqual([[{ audio: true, video: false }]]);
});
it('stops a late outgoing camera grant when the caller cancels ringing', async () => {
  const grant = deferred<ReturnType<typeof camera>>();
  const cam = camera();
  mock.preview.mockReturnValue(grant.promise);
  calls.getState().ring('one', 'video');
  calls.getState().hangup();
  grant.resolve(cam);
  await vi.waitFor(() => expect(cam.stop).toHaveBeenCalled());
  expect(media.getState().preview).toBeNull();
  expect(mock.publish).not.toHaveBeenCalled();
});
it('releases the outgoing preview when signaling rejects a ring', async () => {
  const cam = camera();
  mock.preview.mockResolvedValue(cam);
  calls.getState().ring('one', 'video');
  await vi.waitFor(() => expect(media.getState().preview).toBe(cam));
  const [, , ack] = mock.emit.mock.calls.find(([event]) => event === chat.C2S.callRing)!;
  ack({ ok: false, error: 'unavailable' });
  await vi.waitFor(() => expect(cam.stop).toHaveBeenCalled());
  expect(calls.getState().activeCall).toBeNull();
  expect(media.getState().preview).toBeNull();
});
it.each([chat.S2C.callAccepted, chat.S2C.callDeclined])('dismisses the incoming ring when another device responds with %s', (event) => {
  const [, handle] = mock.on.mock.calls.find(([name]) => name === event)!;
  handle({ conversationId: 'one', accountId: 'player' });
  expect(calls.getState().activeCall).toBeNull();
  expect(mock.emit.mock.calls.some(([name]) => name === chat.C2S.callHangup)).toBe(false);
});
it('waits for the other group members when the first one declines', () => {
  calls.getState().ring('one', 'audio');
  const [, decline] = mock.on.mock.calls.find(([event]) => event === chat.S2C.callDeclined)!;
  decline({ conversationId: 'one', accountId: 'friend', remainingRinging: 1 });
  expect(calls.getState().activeCall?.status).toBe('ringing-out');
  decline({ conversationId: 'one', accountId: 'another', remainingRinging: 0 });
  expect(calls.getState().activeCall).toBeNull();
});
it('keeps voice connected, shows iPad recovery and clears it after a successful camera retry', async () => {
  mock.capture.mockImplementationOnce(async () => {
    throw new DOMException('Denied', 'NotAllowedError');
  });
  await calls.getState().acceptCall('one');
  expect(media.getState().inputs.cam.error).toContain('Настройки веб-сайта');
  expect(media.getState().status).toBe('connected');
  await media.getState().setCam(true);
  expect(media.getState().inputs.cam.error).toBeNull();
});
it('ends signaling when the media connection is lost', async () => {
  await calls.getState().acceptCall('one');
  getCallRoom()!.emit(RoomEvent.Disconnected);
  expect(calls.getState().activeCall).toBeNull();
  expect(mock.emit.mock.calls.some(([event]) => event === chat.C2S.callHangup)).toBe(true);
});
it('restores the camera and keeps the muted microphone off during a same-tab game handoff', async () => {
  const tab = Object.assign(new EventTarget(), {
    location: { href: 'https://test.invalid/game?call=conv:one' },
    history: { replaceState: vi.fn() },
  });
  vi.stubGlobal('window', tab);
  await calls.getState().acceptCall('one');
  await media.getState().setMic(false);
  tab.dispatchEvent(new Event('pagehide'));
  expect(media.getState().status).toBe('idle');
  expect(JSON.parse(sessionStorage.getItem('gamehub.activeCall')!)).toMatchObject({ cam: true, mic: false });
  mock.capture.mockClear();
  await media.getState().resume();
  expect(mock.capture.mock.calls).toEqual([[{ audio: false, video: true }]]);
});
it('resumes a legacy call record with both inputs off', async () => {
  localStorage.setItem(
    'gamehub.activeCall',
    JSON.stringify({ kind: 'conv', conversationId: 'old', savedAt: Date.now() }),
  );
  vi.stubGlobal('window', { location: { href: 'https://test.invalid/game' } });
  await media.getState().resume();
  expect(media.getState().status).toBe('connected');
  expect(mock.capture).not.toHaveBeenCalled();
});

it.each(['ringing', 'connected'])('skips a pending camera while %s and disposes a late grant', async (phase) => {
  const grant = deferred<ReturnType<typeof camera>>();
  const old = camera();
  mock.preview.mockReturnValue(grant.promise);
  calls.getState().ring('one', 'video');
  const since = media.getState().inputs.cam.pendingSince;
  expect(since).toBeTypeOf('number');
  if (phase === 'connected') {
    await calls.getState().acceptCall('one');
    expect(media.getState().inputs.cam.pendingSince).toBe(since);
  }
  media.getState().skipCamera();
  if (phase === 'ringing') await calls.getState().acceptCall('one');
  await vi.waitFor(() => expect(media.getState().inputs.cam.pending).toBe(false));
  expect(mock.capture.mock.calls).toEqual([[{ audio: true, video: false }]]);
  grant.resolve(old);
  await vi.waitFor(() => expect(old.stop).toHaveBeenCalled());
  expect(mock.publish).not.toHaveBeenCalledWith(old);
  expect(media.getState().preview).toBeNull();
  expect(media.getState().microphoneLabel).toBe('USB headset');
  await media.getState().setCam(true);
  expect(getCallRoom()!.localParticipant.isCameraEnabled).toBe(true);
});

it('reports the actual fallback mic and ignores subsequent device loss while muted', async () => {
  const mic = microphone();
  mock.capture.mockResolvedValue([mic]);
  await media.getState().joinConversation('one', { cam: false });
  await vi.waitFor(() => expect(media.getState().microphoneLabel).toBe('USB headset'));
  mic.mediaStreamTrack.readyState = 'ended';
  mic.emit(TrackEvent.Ended);
  expect(media.getState().microphoneLost).toBe(true);
  expect(media.getState().microphoneLabel).toBeNull();
  mic.mediaStreamTrack = { label: 'Built-in Mic', readyState: 'live', muted: false };
  mic.emit(TrackEvent.Restarted);
  expect(media.getState().microphoneNotice).toContain('Built-in Mic');
  expect(media.getState().microphoneLost).toBe(false);
  await media.getState().setMic(false);
  mic.emit(TrackEvent.Ended);
  mic.emit(TrackEvent.Restarted);
  expect(media.getState().microphoneNotice).toBeNull();
  expect(getCallRoom()!.localParticipant.isMicrophoneEnabled).toBe(false);
  expect(mock.capture).toHaveBeenCalledTimes(1);
});

it('uses the system mic on request and replaces only the interrupted input', async () => {
  const old = microphone();
  const replacement = microphone();
  replacement.mediaStreamTrack.label = 'Built-in Mic';
  mock.capture.mockResolvedValueOnce([old]);
  await media.getState().joinConversation('one', { cam: false });
  await vi.waitFor(() => expect(media.getState().microphoneLabel).toBe('USB headset'));
  old.mediaStreamTrack.readyState = 'ended';
  old.emit(TrackEvent.Ended);
  mock.capture.mockResolvedValueOnce([replacement]);
  await media.getState().useSystemMicrophone();
  expect(getCallRoom()!.switchActiveDevice).toHaveBeenCalledWith('audioinput', 'default', false);
  expect(old.stop).toHaveBeenCalled();
  expect(media.getState().microphoneLabel).toBe('Built-in Mic');
  expect(getCallRoom()!.localParticipant.isCameraEnabled).toBe(false);
});

it('detects an ended native microphone even when the SDK sends no track event', async () => {
  const mic = microphone();
  mock.capture.mockResolvedValue([mic]);
  await media.getState().joinConversation('one', { cam: false });
  await vi.waitFor(() => expect(media.getState().microphoneLabel).toBe('USB headset'));
  mic.mediaStreamTrack.readyState = 'ended';
  await vi.waitFor(() => expect(media.getState().microphoneLost).toBe(true), { timeout: 2200 });
  expect(media.getState().microphoneLabel).toBeNull();
  expect(mock.capture).toHaveBeenCalledTimes(1);
});
