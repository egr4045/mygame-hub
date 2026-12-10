/**
 * Call store — the portable-call media layer. Owns the singleton LiveKit `Room` (chatStore keeps the
 * *signaling* — ring/accept/decline over the chat socket — and delegates all media here).
 *
 * Design (portable calls): a call's LiveKit room name never changes for the call's whole life. A
 * conversation call lives in room `<conversationId>`; a game-room call lives in `game:<game>:<room>`
 * — unless the host *bound* that game room onto an existing conversation call (`bindToRoom`), in
 * which case the chat service's registry resolves the game key to the conversation's room and both
 * entry paths converge on one uninterrupted call. Someone navigating hub→game drops their own leg
 * and rejoins the same room (`resume()`, via sessionStorage on a shared origin or the
 * `?call=` URL param across origins); everyone else never reconnects.
 *
 * Media ownership: audio playback belongs to the SDK (`CallView` renders `RoomAudioRenderer` even in
 * `embedded` mode), with per-participant local volume/mute via `RemoteParticipant.setVolume`. Video
 * is handed to the host page: `attachVideo(accountId, el)` mounts a participant's camera into any
 * container the game chooses (e.g. a player card), framework-agnostic.
 */
import { create } from 'zustand';
import {
  Room,
  RoomEvent,
  Track,
  TrackEvent,
  VideoPresets,
  ScreenSharePresets,
  createLocalVideoTrack,
  RemoteParticipant,
  type LocalTrack,
  type LocalVideoTrack,
  type Participant,
  type TrackPublication,
} from 'livekit-client';
import type { chat } from '@mygame/protocol';
import { config } from '../config.js';
import { freshAccessToken, loadSession } from '../authClient.js';
import { DEVICE_KEYS, readCallDevice } from '../utils/callDevices.js';
import { inputHelp, inputProblem, type CallInput } from '../utils/mediaAccess.js';

export type CallKind = 'conv' | 'game';
export type CallMediaStatus = 'idle' | 'connecting' | 'connected';

export interface CallParticipant {
  /** Platform accountId. One account can appear more than once (multi-device — e.g. PC + phone
   *  camera); those entries share `accountId` but differ in `id`. */
  accountId: string;
  /** The unique per-device LiveKit identity (`<accountId>#<device>`). Use this as the React key. */
  id: string;
  name: string;
  isLocal: boolean;
  micOn: boolean;
  camOn: boolean;
  screenOn: boolean;
  speaking: boolean;
  /** Local playback volume (0..1) — what *I* hear, not what they broadcast. */
  volume: number;
  /** Locally muted by me (their track keeps flowing; my playback is silenced). */
  muted: boolean;
}

/** An in-call "come play with us" invite, delivered over the call's own data channel — reaches every
 *  participant regardless of friendship or which page they're on. */
export interface GameCallInvite {
  game: string;
  gameName: string;
  room: string;
  /** Base URL of the game to navigate to (origin + base path), supplied by the inviting client. */
  url: string;
  fromAccountId: string;
  fromName: string;
}

export interface CallJoinOpts {
  mic?: boolean;
  cam?: boolean;
  /** Skip automatic rejoin after navigation for an explicitly opened room. */
  persist?: boolean;
  /** Display label for the default call surface (e.g. the conversation or game name). */
  label?: string;
  /** conv only: the ring type, persisted so a post-navigation resume can restore signaling state. */
  type?: chat.CallType;
}

interface PersistedConvCall {
  kind: 'conv';
  conversationId: string;
  label?: string;
  type?: chat.CallType;
  savedAt: number;
}
interface PersistedGameCall {
  kind: 'game';
  game: string;
  room: string;
  label?: string;
  savedAt: number;
}
type PersistedCall = (PersistedConvCall | PersistedGameCall) & { mic?: boolean; cam?: boolean; alias?: string };
const idleInput = { pending: false, pendingSince: null as number | null, error: null as string | null };

interface CallState {
  inputs: Record<CallInput, typeof idleInput>;
  preview: LocalVideoTrack | null;
  microphoneLabel: string | null;
  microphoneNotice: string | null;
  microphoneLost: boolean;
  skipCamera: () => void;
  useSystemMicrophone: () => Promise<void>;
  prepareOutgoingCamera: (conversationId: string | null) => void;
  status: CallMediaStatus;
  kind: CallKind | null;
  /** `conv:<conversationId>` or `game:<game>:<room>` — stable id of the current call. */
  callKey: string | null;
  /** Set when `kind === 'conv'`. */
  conversationId: string | null;
  /** conv only: the ring type this call started as (audio/video). */
  callType: chat.CallType | null;
  label: string | null;
  participants: CallParticipant[];
  /** Set while this *conversation* call is doubling as a game's lobby call (`bindToRoom`). Carries
   *  the game's own name for it, so the dock reads "Лобби Свояк" instead of the group-chat name for
   *  as long as the binding lives. Cleared by `unbindRoom` and by `leave()`. */
  boundGame: { game: string; room: string; label: string | null } | null;
  /** The host game renders call video itself (`attachVideo`) — the default `CallView` surface hides
   *  its chrome and keeps only the audio pipeline alive. */
  embedded: boolean;
  pendingInvite: GameCallInvite | null;
  error: string | null;

  /** Join (or re-join) a conversation call's media. Does NOT touch signaling — chatStore does. */
  joinConversation: (conversationId: string, opts?: CallJoinOpts) => Promise<boolean>;
  /** Join a game-room call (creates it on first join; resolves a host's bind to a shared room). */
  joinGameRoom: (game: string, room: string, opts?: CallJoinOpts) => Promise<boolean>;
  /** Disconnect media and clear persistence. Signaling-aware callers should prefer
   *  `mygame.call.leave()` / chatStore.hangup(), which also notify the chat service. */
  leave: (reason?: string) => void;

  setMic: (on: boolean) => Promise<void>;
  setCam: (on: boolean) => Promise<void>;
  setScreenShare: (on: boolean) => Promise<void>;
  /** Local playback volume for one participant (0..1). */
  setVolume: (accountId: string, volume: number) => void;
  /** Locally mute/unmute one participant's audio (my playback only). */
  setMuted: (accountId: string, muted: boolean) => void;
  /** Mount `accountId`'s camera into `el`; returns a detach function. Safe to call before their
   *  video exists — the track is attached the moment it arrives. */
  attachVideo: (accountId: string, el: HTMLElement) => () => void;
  setEmbedded: (embedded: boolean) => void;

  /** Host: alias `game:<game>:<room>` onto my current conversation call so game-side joiners land in
   *  the same LiveKit room. True if already a game call for that exact room. `label` names the call
   *  while the binding lives (see `boundGame`). */
  bindToRoom: (target: { game: string; room: string; label?: string }) => Promise<boolean>;
  /** Release a `bindToRoom` alias — the game room stops resolving to this conversation's LiveKit
   *  room. Call it when the game ends: the binding otherwise lingers for its whole server-side TTL,
   *  and a game reusing that room code later would land its players in this call. The media itself is
   *  untouched — the party keeps talking, it just stops being that game's lobby. */
  unbindRoom: (target: { game: string; room: string }) => Promise<boolean>;
  /** Host: push a "come play" invite to every call participant over the data channel. */
  inviteToGame: (invite: { game: string; gameName: string; room: string; url: string }) => void;
  dismissInvite: () => void;

  /** Re-join the call this browser was in before a page navigation: `?call=` URL param first
   *  (cross-origin handoff), then this tab's saved call. Called by `mygame.init()`. */
  resume: () => Promise<void>;
}

// --- module singletons (media objects don't belong in Zustand state) --------------------------

let callRoom: Room | null = null;
/** The live LiveKit room for the current call, if connected. UI layers (CallView's RoomContext)
 *  read it directly; media events are already projected into the store's `participants`. */
export const getCallRoom = (): Room | null => callRoom;

const videoTargets = new Map<string, Set<HTMLElement>>(); // accountId -> containers
const attachedEl = new Map<HTMLElement, { track: Track; media: HTMLMediaElement }>();
const playback = new Map<string, { volume: number; muted: boolean }>(); // accountId -> local prefs

const PERSIST_KEY = 'gamehub.activeCall';
/** A persisted call older than this is stale (tab closed mid-call, not a navigation) — don't
 *  surprise-rejoin. Refreshed every minute while connected, so long sessions stay resumable. */
const PERSIST_MAX_AGE_MS = 15 * 60 * 1000;
let persistTimer: ReturnType<typeof setInterval> | null = null;
let currentPersist: PersistedCall | null = null;

const persist = (c: PersistedCall | null): void => {
  currentPersist = c;
  try {
    if (c) sessionStorage.setItem(PERSIST_KEY, JSON.stringify(c));
    else sessionStorage.removeItem(PERSIST_KEY);
    localStorage.removeItem(PERSIST_KEY);
  } catch {
    /* storage unavailable — resume just won't work */
  }
};

const loadPersisted = (): PersistedCall | null => {
  try {
    const inTab = sessionStorage.getItem(PERSIST_KEY);
    const raw = inTab ?? localStorage.getItem(PERSIST_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as PersistedCall;
    if (typeof c.savedAt !== 'number' || Date.now() - c.savedAt > PERSIST_MAX_AGE_MS) {
      persist(null);
      return null;
    }
    return inTab ? c : { ...c, mic: false, cam: false };
  } catch {
    return null;
  }
};

/** Parse a `?call=` param (`conv:<id>` / `game:<game>:<room>`) into a resume target. */
const parseCallKey = (raw: string): PersistedCall | null => {
  if (raw.startsWith('conv:')) {
    const conversationId = raw.slice('conv:'.length);
    return conversationId ? { kind: 'conv', conversationId, savedAt: Date.now() } : null;
  }
  if (raw.startsWith('game:')) {
    const rest = raw.slice('game:'.length);
    const sep = rest.indexOf(':');
    if (sep <= 0 || sep === rest.length - 1) return null;
    return { kind: 'game', game: rest.slice(0, sep), room: rest.slice(sep + 1), savedAt: Date.now() };
  }
  return null;
};

const persistedKey = (call: PersistedCall): string => call.kind === 'conv'
  ? `conv:${call.conversationId}` : `game:${call.game}:${call.room}`;

const videoCaptureOptions = () => {
  const camId = readCallDevice(DEVICE_KEYS.cam);
  return { resolution: VideoPresets.h720.resolution, ...(camId ? { deviceId: { ideal: camId } } : {}) };
};

const createCallRoom = (): Room => {
  const micId = readCallDevice(DEVICE_KEYS.mic);
  const speakerId = readCallDevice(DEVICE_KEYS.speaker);
  return new Room({
    disconnectOnPageLeave: false,
    adaptiveStream: true,
    dynacast: true,
    videoCaptureDefaults: videoCaptureOptions(),
    audioCaptureDefaults: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      ...(micId ? { deviceId: { ideal: micId } } : {}),
    },
    // Default speaker (sinkId) — browsers without setSinkId (iOS Safari) just ignore it.
    ...(speakerId ? { audioOutput: { deviceId: speakerId } } : {}),
    publishDefaults: {
      stopMicTrackOnMute: true,
      simulcast: true,
      videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
      screenShareEncoding: ScreenSharePresets.h1080fps15.encoding,
      red: true,
      dtx: true,
    },
    stopLocalTrackOnUnpublish: true,
  });
};

const authedPost = async (url: string, body: unknown): Promise<Response | null> => {
  const token = await freshAccessToken();
  if (!token) return null;
  try {
    return await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  } catch {
    return null;
  }
};

const fetchToken = async (path: string, body: unknown): Promise<chat.CallTokenResponse | null> => {
  const res = await authedPost(`${config.chatUrl}${path}`, body);
  if (!res?.ok) return null;
  return (await res.json()) as chat.CallTokenResponse;
};

/** The platform accountId behind a LiveKit participant. Identity is minted `<accountId>#<device>`
 *  and the accountId also rides in `metadata`; multiple devices of one account share this. */
const accountOf = (p: { identity: string; metadata?: string | undefined }): string => {
  if (p.metadata) {
    try {
      const m = JSON.parse(p.metadata) as { accountId?: string };
      if (m.accountId) return m.accountId;
    } catch {
      /* fall through to the identity prefix */
    }
  }
  return p.identity.split('#')[0] ?? p.identity;
};

// --- video attach plumbing (keyed by base accountId, so a game's attachVideo(accountId) matches
//     whichever device is actually publishing that person's camera) --------------------------------

const detachFromContainer = (el: HTMLElement): void => {
  const attached = attachedEl.get(el);
  if (!attached) return;
  attached.track.detach(attached.media);
  attached.media.remove();
  attachedEl.delete(el);
};

const attachTrackTo = (track: Track, el: HTMLElement): void => {
  if (attachedEl.get(el)?.track === track) return;
  detachFromContainer(el);
  const video = document.createElement('video');
  video.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;';
  video.muted = true;
  video.playsInline = true;
  el.appendChild(video);
  track.attach(video);
  attachedEl.set(el, { track, media: video });
};

/** The camera track for `accountId` — across devices, the first device of that account that's
 *  actually publishing a camera (so PC-plays / phone-streams-camera resolves to the phone). */
const cameraTrackOf = (accountId: string, excluded?: Participant | Track): Track | null => {
  if (!callRoom) return null;
  for (const p of [callRoom.localParticipant, ...callRoom.remoteParticipants.values()]) {
    if (accountOf(p) !== accountId || p === excluded) continue;
    const publication = p.getTrackPublication(Track.Source.Camera);
    if (publication?.track && !publication.isMuted && publication.track !== excluded) return publication.track;
  }
  return null;
};

const attachToTargets = (accountId: string, excluded?: Participant | Track): void => {
  const targets = videoTargets.get(accountId);
  if (!targets?.size) return;
  const track = cameraTrackOf(accountId, excluded);
  for (const el of targets) {
    if (track) attachTrackTo(track, el);
    else detachFromContainer(el);
  }
};

const detachAll = (): void => {
  for (const el of [...attachedEl.keys()]) detachFromContainer(el);
};

// --- store --------------------------------------------------------------------------------------

const toCallParticipant = (p: Participant, isLocal: boolean): CallParticipant => {
  const accountId = accountOf(p);
  const prefs = playback.get(accountId);
  return {
    accountId,
    id: p.identity,
    name: p.name || accountId,
    isLocal,
    micOn: p.isMicrophoneEnabled,
    camOn: p.isCameraEnabled,
    screenOn: p.isScreenShareEnabled,
    speaking: p.isSpeaking,
    volume: prefs?.volume ?? 1,
    muted: prefs?.muted ?? false,
  };
};

export const useCallStore = create<CallState>((set, get) => {
  let micWanted = false;
  let micHealthTimer: ReturnType<typeof setInterval> | undefined;
  const syncMicrophone = (): void => {
    if (!callRoom) return;
    const local = callRoom.localParticipant;
    const track = local.getTrackPublication(Track.Source.Microphone)?.track?.mediaStreamTrack;
    const name = local.isMicrophoneEnabled && track && track.readyState !== 'ended'
      ? track.label || 'Системный микрофон' : null;
    const previous = get();
    if (micWanted && !previous.inputs.mic.pending) {
      if (!name && previous.microphoneLabel) {
        set({ microphoneLabel: null, microphoneLost: true, microphoneNotice: 'Связь с микрофоном прервалась.' });
        return;
      }
      if (name && (previous.microphoneLost || (previous.microphoneLabel && name !== previous.microphoneLabel))) {
        set({ microphoneLabel: name, microphoneLost: false, microphoneNotice: `Теперь используется микрофон · ${name}` });
        return;
      }
    }
    if (name !== previous.microphoneLabel) set({ microphoneLabel: name });
  };
  const syncParticipants = (): void => {
    if (!callRoom) {
      set({ participants: [] });
      return;
    }
    const list: CallParticipant[] = [
      toCallParticipant(callRoom.localParticipant, true),
      ...[...callRoom.remoteParticipants.values()].map((p) => toCallParticipant(p, false)),
    ];
    syncMicrophone();
    set({ participants: list });
  };

  const applyPlayback = (accountId: string): void => {
    if (!callRoom) return;
    const prefs = playback.get(accountId);
    const vol = prefs?.muted ? 0 : (prefs?.volume ?? 1);
    // A person may be in from several devices — apply my local volume/mute to all of them.
    for (const p of callRoom.remoteParticipants.values()) {
      if (p instanceof RemoteParticipant && accountOf(p) === accountId) p.setVolume(vol);
    }
  };

  const wireRoom = (room: Room): void => {
    const inspectMicrophone = () => {
      if (callRoom === room && micWanted && !globalThis.document?.hidden) syncMicrophone();
    };
    // Some devices change the live native track without delivering an ended/devicechange event.
    // Only read the current publication. This never acquires or unmutes a device.
    micHealthTimer = setInterval(inspectMicrophone, 1200);
    room.on(RoomEvent.MediaDevicesChanged, inspectMicrophone);
    room.on(RoomEvent.ActiveDeviceChanged, syncParticipants);
    room.on(RoomEvent.ParticipantConnected, () => syncParticipants());
    room.on(RoomEvent.ParticipantDisconnected, (p) => {
      attachToTargets(accountOf(p), p);
      syncParticipants();
    });
    room.on(RoomEvent.TrackSubscribed, (_track, pub: TrackPublication, participant) => {
      if (pub.source === Track.Source.Camera) attachToTargets(accountOf(participant));
      if (pub.kind === Track.Kind.Audio) applyPlayback(accountOf(participant));
      syncParticipants();
    });
    room.on(RoomEvent.TrackUnsubscribed, (track, pub: TrackPublication, participant) => {
      if (pub.source === Track.Source.Camera) attachToTargets(accountOf(participant), track);
      syncParticipants();
    });
    room.on(RoomEvent.LocalTrackPublished, (pub) => {
      if (pub.source === Track.Source.Microphone) {
        pub.track?.on(TrackEvent.Ended, inspectMicrophone);
        pub.track?.on(TrackEvent.Restarted, inspectMicrophone);
      }
      if (pub.source === Track.Source.Camera) attachToTargets(accountOf(room.localParticipant));
      syncParticipants();
    });
    room.on(RoomEvent.LocalTrackUnpublished, (pub) => {
      if (pub.source === Track.Source.Microphone) {
        pub.track?.off(TrackEvent.Ended, inspectMicrophone);
        pub.track?.off(TrackEvent.Restarted, inspectMicrophone);
      }
      if (pub.source === Track.Source.Camera) attachToTargets(accountOf(room.localParticipant), room.localParticipant);
      syncParticipants();
    });
    const refreshTrack = (pub: TrackPublication, participant: Participant): void => {
      if (callRoom !== room) return;
      if (pub.source === Track.Source.Camera) attachToTargets(accountOf(participant));
      const input = pub.source === Track.Source.Camera ? 'cam' : pub.source === Track.Source.Microphone ? 'mic' : null;
      if (input && participant === room.localParticipant && !get().inputs[input].pending) {
        if (pub.isMuted) {
          setInputState(input, false, inputHelp(input, 'failed'));
          if (currentPersist) persist({ ...currentPersist, [input]: false });
        } else {
          setInputState(input, false);
          if (currentPersist) persist({ ...currentPersist, [input]: true });
        }
      }
      syncParticipants();
    };
    room.on(RoomEvent.TrackMuted, refreshTrack);
    room.on(RoomEvent.TrackUnmuted, refreshTrack);
    room.on(RoomEvent.ActiveSpeakersChanged, () => syncParticipants());
    room.on(RoomEvent.DataReceived, (payload) => {
      try {
        const msg = JSON.parse(new TextDecoder().decode(payload)) as Partial<GameCallInvite> & { t?: string };
        if (
          msg.t === 'mygame.gameInvite' &&
          typeof msg.game === 'string' &&
          typeof msg.gameName === 'string' &&
          typeof msg.room === 'string' &&
          typeof msg.url === 'string'
        ) {
          set({
            pendingInvite: {
              game: msg.game,
              gameName: msg.gameName,
              room: msg.room,
              url: msg.url,
              fromAccountId: typeof msg.fromAccountId === 'string' ? msg.fromAccountId : '',
              fromName: typeof msg.fromName === 'string' ? msg.fromName : '',
            },
          });
        }
      } catch {
        /* not ours */
      }
    });
  };

  let connection: Promise<boolean> | null = null;
  let skippedConversation: string | null = null;
  let outgoing: { id: string; camera: Promise<LocalVideoTrack> } | null = null;
  const prepareOutgoingCamera = (conversationId: string | null) => {
    skippedConversation = null;
    if (outgoing) {
      // Disposing a pending prompt must also release a later grant.
      void outgoing.camera.then(track => track.stop(), () => {});
      outgoing = null;
      set({ preview: null });
      setInputState('cam', false);
    }
    if (!conversationId || callRoom) return;
    setInputState('cam', true);
    const camera = createLocalVideoTrack(videoCaptureOptions());
    outgoing = { id: conversationId, camera };
    void camera.then(track => {
      if (outgoing?.camera === camera) {
        set({ preview: track });
        setInputState('cam', false);
      }
    }, error => {
      if (outgoing?.camera === camera) setInputState('cam', false, inputHelp('cam', inputProblem(error)));
    });
  };
  let navigating = false;
  const onPageHide = () => {
    navigating = true;
    try { get().leave(); } finally { navigating = false; }
  };
  const staged = new Map<CallInput, LocalTrack>();
  const inputRevision = { mic: 0, cam: 0 };
  const setInputState = (kind: CallInput, pending: boolean, error: string | null = null) =>
    set((s) => ({ inputs: { ...s.inputs, [kind]: {
      pending, error, pendingSince: pending ? s.inputs[kind].pendingSince ?? Date.now() : null,
    } } }));

  const changeInput = async (kind: CallInput, enabled: boolean, systemMic: boolean): Promise<void> => {
    const room = callRoom;
    if (!room) return;
    const revision = ++inputRevision[kind];
    const current = () => callRoom === room && revision === inputRevision[kind];
    const local = room.localParticipant;
    const source = kind === 'mic' ? Track.Source.Microphone : Track.Source.Camera;
    let captured: LocalTrack | undefined;
    if (kind === 'mic') {
      micWanted = enabled;
      set({ microphoneLost: false, microphoneNotice: null });
    }
    setInputState(kind, true);
    if (!enabled && currentPersist) persist({ ...currentPersist, [kind]: false });
    try {
      const existing = local.getTrackPublication(source)?.track;
      // Reacquire interrupted inputs through the cancellable capture path. A muted camera
      // must not unmute its old publication when a dismissed OS prompt eventually resolves.
      if (enabled && existing && (systemMic || existing.mediaStreamTrack.readyState === 'ended'
        || existing.mediaStreamTrack.muted || (kind === 'cam' && existing.isMuted))) {
        await local.unpublishTrack(existing);
        if (!current()) return;
      }
      if (systemMic) {
        await room.switchActiveDevice('audioinput', 'default', false);
        if (!current()) return;
      }
      if (enabled && !local.getTrackPublication(source)) {
        const ready = connection;
        if (kind === 'cam' && outgoing && outgoing.id === get().conversationId) {
          const prepared = outgoing;
          outgoing = null; // Transfer ownership, including a still-pending permission request.
          captured = await prepared.camera;
        } else {
          [captured] = await local.createTracks({ audio: kind === 'mic', video: kind === 'cam' });
        }
        if (!captured) throw new Error('Empty capture');
        if (!current()) return;
        staged.set(kind, captured);
        if (kind === 'cam') set({ preview: captured as LocalVideoTrack });
        if (!(await ready) || !current()) return;
        await local.publishTrack(captured, { source });
        if (!current()) {
          await local.unpublishTrack(captured);
          return;
        }
        staged.delete(kind);
        captured = undefined; // The room now owns this track until unpublish/disconnect.
      } else {
        if (!enabled) staged.get(kind)?.stop();
        if (kind === 'mic') await local.setMicrophoneEnabled(enabled);
        else await local.setCameraEnabled(enabled);
      }
      if (current()) {
        if (enabled && !(kind === 'mic' ? local.isMicrophoneEnabled : local.isCameraEnabled)) {
          throw new Error('Input stopped before publishing');
        }
        if (currentPersist) persist({ ...currentPersist, [kind]: enabled });
        syncParticipants();
        setInputState(kind, false);
      }
    } catch (error) {
      if (current()) {
        setInputState(kind, false, inputHelp(kind, inputProblem(error)));
        throw error;
      }
    } finally {
      if (captured) {
        captured.stop();
        if (staged.get(kind) === captured) staged.delete(kind);
      }
      if (current() && kind === 'cam') set({ preview: null });
    }
  };

  const operations = new Map<CallInput, { enabled: boolean; done: Promise<void> }>();
  const setInput = (kind: CallInput, enabled: boolean, systemMic = false): Promise<void> => {
    const previous = operations.get(kind);
    if (previous?.enabled === enabled) return previous.done;
    const room = callRoom;
    const run = () => callRoom === room && operations.get(kind) === operation ? changeInput(kind, enabled, systemMic) : undefined;
    // Disabling invalidates a pending capture immediately. A subsequent enable waits for the mute.
    const operation = { enabled, done: Promise.resolve() };
    operations.set(kind, operation);
    const result = enabled && previous ? previous.done.then(run, run) : changeInput(kind, enabled, systemMic);
    operation.done = result.finally(() => {
      if (operations.get(kind) === operation) operations.delete(kind);
    });
    return operation.done;
  };

  const joinInternal = (
    kind: CallKind,
    callKey: string,
    persistAs: PersistedCall,
    tokenReq: () => Promise<chat.CallTokenResponse | null>,
    opts: CallJoinOpts,
  ): Promise<boolean> => {
    if (get().callKey === callKey && connection) return connection;
    if (callRoom) get().leave();
    let room: Room;
    try {
      room = createCallRoom();
    } catch {
      get().leave('Этот браузер не смог открыть звонок. Попробуйте Safari или Chrome.');
      return Promise.resolve(false);
    }
    callRoom = room;
    if (typeof window !== 'undefined') window.addEventListener?.('pagehide', onPageHide);
    wireRoom(room);
    set({
      status: 'connecting',
      kind,
      callKey,
      conversationId: persistAs.kind === 'conv' ? persistAs.conversationId : null,
      callType: opts.type ?? 'video',
      label: opts.label ?? null,
      error: null,
    });

    const connect = async (): Promise<boolean> => {
      try {
        const token = await tokenReq();
        if (callRoom !== room) return false;
        if (!token) throw new Error('No call token');
        if (!opts.label && token.label) set({ label: token.label });
        await room.connect(token.url, token.token);
      } catch {
        if (callRoom === room) get().leave('Не удалось подключиться к звонку. Проверьте соединение и попробуйте снова.');
        return false;
      }
      if (callRoom !== room) return false;
      room.once(RoomEvent.Disconnected, () => {
        if (callRoom === room) get().leave('Соединение со звонком потеряно');
      });
      if (opts.persist !== false) {
        persist({ ...persistAs, mic: false, cam: false, savedAt: Date.now() });
        persistTimer = setInterval(() => {
          if (currentPersist) persist({ ...currentPersist, savedAt: Date.now() });
        }, 60_000);
      }
      set({ status: 'connected' });
      syncParticipants();
      for (const p of [room.localParticipant, ...room.remoteParticipants.values()]) {
        attachToTargets(accountOf(p));
        applyPlayback(accountOf(p));
      }
      return true;
    };
    connection = connect();
    // Start capture in the join gesture. Each permission and the transport settle independently.
    if (opts.cam && !(persistAs.kind === 'conv' && skippedConversation === persistAs.conversationId)) {
      void setInput('cam', true).catch(() => {});
    }
    skippedConversation = null;
    if (opts.mic ?? true) void setInput('mic', true).catch(() => {});
    return connection;
  };

  return {
    inputs: { mic: idleInput, cam: idleInput },
    preview: null,
    microphoneLabel: null,
    microphoneNotice: null,
    microphoneLost: false,
    useSystemMicrophone: () => setInput('mic', true, true),
    skipCamera: () => {
      if (callRoom) {
        void setInput('cam', false).catch(() => {});
      } else if (outgoing) {
        const id = outgoing.id;
        prepareOutgoingCamera(null);
        skippedConversation = id;
      }
    },
    prepareOutgoingCamera,
    status: 'idle',
    kind: null,
    callKey: null,
    conversationId: null,
    callType: null,
    label: null,
    participants: [],
    boundGame: null,
    embedded: false,
    pendingInvite: null,
    error: null,

    joinConversation: (conversationId, opts = {}) =>
      joinInternal(
        'conv',
        `conv:${conversationId}`,
        { kind: 'conv', conversationId, savedAt: 0, ...(opts.label ? { label: opts.label } : {}), ...(opts.type ? { type: opts.type } : {}) },
        () => fetchToken('/chat/call/token', { conversationId }),
        opts,
      ),

    joinGameRoom: (game, room, opts = {}) =>
      joinInternal(
        'game',
        `game:${game}:${room}`,
        { kind: 'game', game, room, savedAt: 0, ...(opts.label ? { label: opts.label } : {}) },
        () => fetchToken('/chat/call/room-token', { game, room }),
        opts,
      ),

    leave: (reason) => {
      prepareOutgoingCamera(null);
      operations.clear();
      micWanted = false;
      clearInterval(micHealthTimer);
      connection = null;
      if (typeof window !== 'undefined') window.removeEventListener?.('pagehide', onPageHide);
      for (const track of staged.values()) track.stop();
      staged.clear();
      if (navigating) currentPersist = null; // Keep the tab's handoff for the next document.
      else persist(null);
      if (persistTimer) {
        clearInterval(persistTimer);
        persistTimer = null;
      }
      const room = callRoom;
      callRoom = null; // before disconnect, so the once-Disconnected guard treats this as intentional
      void room?.disconnect();
      detachAll();
      set({
        status: 'idle',
        kind: null,
        callKey: null,
        conversationId: null,
        callType: null,
        label: null,
        boundGame: null,
        participants: [],
        embedded: false,
        inputs: { mic: idleInput, cam: idleInput },
        preview: null,
        microphoneLabel: null,
        microphoneLost: false,
        microphoneNotice: null,
        error: reason ?? null,
        // Приглашение живёт только внутри звонка: без этого модалка «Присоединиться»
        // висела бы и после выхода, ведя в комнату, которой для нас больше нет.
        pendingInvite: null,
      });
    },

    setMic: (on) => setInput('mic', on),
    setCam: (on) => setInput('cam', on),
    setScreenShare: async (on) => {
      if (!callRoom) return;
      try {
        await callRoom.localParticipant.setScreenShareEnabled(on, { audio: true, contentHint: 'detail' });
      } catch {
        // user dismissed the OS picker, or capture was denied — non-fatal, leave state as-is
      }
      syncParticipants();
    },

    setVolume: (accountId, volume) => {
      const v = Math.min(1, Math.max(0, volume));
      playback.set(accountId, { volume: v, muted: playback.get(accountId)?.muted ?? false });
      applyPlayback(accountId);
      syncParticipants();
    },
    setMuted: (accountId, muted) => {
      playback.set(accountId, { volume: playback.get(accountId)?.volume ?? 1, muted });
      applyPlayback(accountId);
      syncParticipants();
    },

    attachVideo: (accountId, el) => {
      let targets = videoTargets.get(accountId);
      if (!targets) {
        targets = new Set();
        videoTargets.set(accountId, targets);
      }
      targets.add(el);
      const track = cameraTrackOf(accountId);
      if (track) attachTrackTo(track, el);
      return () => {
        targets.delete(el);
        if (!targets.size) videoTargets.delete(accountId);
        detachFromContainer(el);
      };
    },

    setEmbedded: (embedded) => set({ embedded }),

    bindToRoom: async ({ game, room, label }) => {
      const { kind, conversationId, callKey } = get();
      if (kind === 'game') return callKey === `game:${game}:${room}`; // already IS that room's call
      if (kind !== 'conv' || !conversationId) return false;
      const res = await authedPost(`${config.chatUrl}/chat/call/bind`, {
        conversationId,
        game,
        room,
        ...(label ? { label } : {}),
      });
      const ok = res?.ok ?? false;
      if (ok && get().callKey === callKey) {
        set({ boundGame: { game, room, label: label ?? null } });
        if (currentPersist) persist({ ...currentPersist, alias: `game:${game}:${room}` });
      }
      return ok;
    },

    unbindRoom: async ({ game, room }) => {
      const res = await authedPost(`${config.chatUrl}/chat/call/unbind`, { game, room });
      const ok = res?.ok ?? false;
      // Drop the local marker even on a failed request: the game is over either way, and a stale
      // "this call is that game's lobby" title is worse than losing the retry.
      const bound = get().boundGame;
      if (bound && bound.game === game && bound.room === room) {
        set({ boundGame: null });
        if (currentPersist) {
          const { alias: _alias, ...rest } = currentPersist;
          persist(rest);
        }
      }
      return ok;
    },

    inviteToGame: ({ game, gameName, room, url }) => {
      if (!callRoom) return;
      const me = callRoom.localParticipant;
      const msg: GameCallInvite & { t: string } = {
        t: 'mygame.gameInvite',
        game,
        gameName,
        room,
        url,
        fromAccountId: me.identity,
        fromName: me.name || me.identity,
      };
      void callRoom.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(msg)), { reliable: true });
    },

    dismissInvite: () => set({ pendingInvite: null }),

    resume: async () => {
      if (callRoom || typeof window === 'undefined') return;
      // No session yet (e.g. init() ran before the host page finished its own auth bridge): leave
      // the `?call=` param and localStorage untouched so a later resume() — via
      // `mygame.auth.adoptSession` — can still consume them. Joining would only fail anyway.
      if (!loadSession()) return;
      let target: PersistedCall | null = null;
      try {
        const url = new URL(window.location.href);
        const raw = url.searchParams.get('call');
        if (raw) {
          url.searchParams.delete('call');
          window.history.replaceState({}, '', url.toString());
          target = parseCallKey(raw);
        }
      } catch {
        /* ignore */
      }
      const saved = loadPersisted();
      if (!target || (saved && persistedKey(target) === persistedKey(saved))) target = saved;
      else if (saved && persistedKey(target) === saved.alias) target = { ...target, mic: saved.mic === true, cam: saved.cam === true };
      if (!target) return;
      const inputs = { mic: target.mic === true, cam: target.cam === true, ...(target.label ? { label: target.label } : {}) };
      if (target.kind === 'game') {
        await get().joinGameRoom(target.game, target.room, inputs);
      } else {
        // Media rejoins here; chatStore re-registers the signaling side (callAccept) once its socket
        // connects and notices this conv call is live — see chatStore's 'connect' handler.
        await get().joinConversation(target.conversationId, {
          ...inputs,
          ...(target.type ? { type: target.type } : {}),
        });
      }
    },
  };
});
