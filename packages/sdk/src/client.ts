/**
 * The framework-agnostic mygame client — the imperative API a game embeds via `mygame.init()`.
 * No React: games (React, Vue, vanilla) call these methods and listen to events; the SDK renders the
 * overlay itself. The hub uses the React hooks instead (same underlying stores).
 */
import type {
  social,
  Achievement,
  ChangelogEntry,
  DiscussionPost,
  DiscussionThread,
  GameStat,
  ProfileResponse,
  RegisterCatalogRequest,
  TitleAchievementRef,
} from '@mygame/protocol';
import { configure, type ConfigureOptions } from './config.js';
import { playSound } from './sound.js';
import {
  loadSession,
  saveSession,
  login as authLogin,
  register as authRegister,
  clearSession,
  getHandoff,
  exchangeHandoff,
  grantAchievement,
  getAchievements,
  registerAchievementCatalog,
  getProfile,
  setAvatar,
  setWallpaper,
  setTitleAchievement,
  type Session,
} from './authClient.js';
import {
  recordGameEnter,
  getGameStats,
  startPlaytimeHeartbeat,
  stopPlaytimeHeartbeat,
} from './statsClient.js';
import { getChangelog, getThreads, getThread, createThread, createPost } from './communityClient.js';
import { useSocialStore } from './state/socialStore.js';
import { useChatStore, type ChatSession } from './state/chatStore.js';
import {
  useCallStore,
  type CallJoinOpts,
  type CallKind,
  type CallMediaStatus,
  type CallParticipant,
  type GameCallInvite,
} from './state/callStore.js';
import { useMenuStore, type MenuItem } from './state/menuStore.js';
import { useToastStore, type ToastData } from './state/toastStore.js';
import { useNotificationPrefsStore } from './state/notificationPrefsStore.js';
import { Emitter } from './emitter.js';
import { mountOverlay, unmountOverlay } from './overlay/mount.js';

/** Re-exported for convenience — `social.Activity` and protocol's flat `TitleAchievementRef` are
 *  otherwise only reachable by importing `@mygame/protocol` directly. */
export type Activity = social.Activity;
export type { TitleAchievementRef };

export interface MygameAccount {
  accountId: string;
  displayName: string;
}

/** The snapshot `mygame.call.getState()` hands to non-React hosts (Vue/vanilla games polling or
 *  subscribing via `mygame.call.subscribe`). */
export interface MygameCallState {
  /** Browser label of the input currently sending voice, or null while muted. */
  microphoneLabel: string | null;
  inputs: ReturnType<typeof useCallStore.getState>['inputs'];
  status: CallMediaStatus;
  kind: CallKind | null;
  callKey: string | null;
  /** Set when `kind === 'conv'` — a game needs it to know *which* conversation call it bound onto. */
  conversationId: string | null;
  /** Display name of the current call, if it has one. */
  label: string | null;
  /** Non-null while this conversation call is doubling as a game's lobby call (`bindToRoom`). */
  boundGame: { game: string; room: string; label: string | null } | null;
  participants: CallParticipant[];
  embedded: boolean;
  pendingInvite: GameCallInvite | null;
  error: string | null;
}

export type MygameInitOptions = ConfigureOptions;

interface MygameEvents {
  ready: { gameId: string };
}

class MygameClient {
  gameId: string | null = null;
  private activeAccountId: string | null = null;
  private readonly emitter = new Emitter<MygameEvents>();

  /** Set service endpoints before a login or handoff on a different origin. */
  readonly configure = configure;

  private readonly revive = (): void => {
    if (!loadSession() || document.visibilityState !== 'visible') return;
    void this.social.connect();
    void useChatStore.getState().connect();
    void useCallStore.getState().resume();
  };

  private disconnectAccount(): void {
    stopPlaytimeHeartbeat();
    useSocialStore.getState().disconnect();
    useChatStore.getState().disconnect();
    this.activeAccountId = null;
  }

  private startAccount(session: Session, gameChanged = false): void {
    const accountChanged = this.activeAccountId !== session.accountId;
    if (accountChanged && this.activeAccountId !== null) this.disconnectAccount();
    this.activeAccountId = session.accountId;
    if (accountChanged) {
      void this.social.connect();
      void useChatStore.getState().connect();
      void useCallStore.getState().resume();
    }
    if (this.gameId && (accountChanged || gameChanged)) {
      stopPlaytimeHeartbeat();
      void recordGameEnter(this.gameId);
      startPlaytimeHeartbeat(this.gameId);
    }
  }

  private afterLogin = <T extends Session | null>(session: T): T => {
    if (session && this.gameId) this.startAccount(session);
    return session;
  };

  init(gameId: string, opts: MygameInitOptions = {}): void {
    configure(opts);
    const gameChanged = this.gameId !== gameId;
    if (!this.gameId) {
      mountOverlay();
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', this.revive);
        window.addEventListener('online', this.revive);
        window.addEventListener('pageshow', this.revive);
      }
    }
    this.gameId = gameId;
    const session = loadSession();
    if (session) this.startAccount(session, gameChanged);
    this.emitter.emit('ready', { gameId });
  }

  /** Release game resources when an SPA removes the game from the page. */
  destroy(): void {
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.revive);
      window.removeEventListener('online', this.revive);
      window.removeEventListener('pageshow', this.revive);
    }
    this.disconnectAccount();
    unmountOverlay();
    this.gameId = null;
  }

  readonly auth = {
    getAccount: (): MygameAccount | null => {
      const s = loadSession();
      return s ? { accountId: s.accountId, displayName: s.displayName } : null;
    },
    getToken: (): string | null => loadSession()?.accessToken ?? null,
    login: (displayName: string, password: string): Promise<Session> => authLogin(displayName, password).then(this.afterLogin),
    register: (displayName: string, password: string): Promise<Session> => authRegister(displayName, password).then(this.afterLogin),
    logout: (): void => {
      clearSession();
      this.disconnectAccount();
    },
    getHandoff: (): Promise<string | null> => getHandoff(),
    /** Redeem a hub `?pt=` handoff token for a session on this origin — no password needed. Null on
     *  failure (expired/invalid token). This is how a game embedding the SDK completes hub SSO. */
    loginWithToken: (handoffToken: string): Promise<Session | null> => exchangeHandoff(handoffToken).then(this.afterLogin),
    /**
     * Adopt a platform session obtained outside the SDK — for games whose *server* redeems the
     * handoff token (their own `/auth/platform-bridge` → the platform's one-shot `/auth/exchange`)
     * and hands the resulting session to the browser. Saves it and brings the social/chat links
     * (and any resumable call) up without a second exchange.
     */
    adoptSession: (session: Session): void => {
      saveSession(session);
      this.startAccount(session);
    },
  };

  readonly social = {
    connect: (): Promise<void> => useSocialStore.getState().connect(),
    disconnect: (): void => useSocialStore.getState().disconnect(),
    /** The live, connected identity — richer than `auth.getAccount()` (also carries avatar/title). */
    getMe: (): social.MeEvent | null => useSocialStore.getState().me,
    getFriends: (): social.Friend[] => useSocialStore.getState().friends,
    /** Friend by short code (or raw accountId); resolves with the server ack ({ ok } / { error }). */
    addByCode: (code: string): Promise<social.RequestAck> => useSocialStore.getState().addByCode(code),
    setActivity: (activity: social.Activity): void => useSocialStore.getState().setActivity(activity),
    createInvite: (target: social.InviteTarget): Promise<string | null> =>
      useSocialStore.getState().createInvite(target),
    inviteFriend: (accountId: string, target: social.InviteTarget): void =>
      useSocialStore.getState().inviteFriend(accountId, target),
    /** Subscribe to social-store changes; returns an unsubscribe. */
    subscribe: (cb: () => void): (() => void) => useSocialStore.subscribe(cb),
  };

  readonly chat = {
    /** Toggle the chat window (the SDK-shipped widget — see `ChatWidget`). */
    open: (): void => useChatStore.getState().toggleChat(),
    /** Find-or-create a DM with `userId` and open it. */
    openWithUser: (userId: string, userName: string): void =>
      useChatStore.getState().openChatWithUser(userId, userName),
    /** Create a group (I'm added automatically) and open it. */
    createGroup: (name: string, memberIds: string[]): void => useChatStore.getState().createGroup(name, memberIds),
    /** Group only; any current member may add others. */
    addMembers: (conversationId: string, memberIds: string[]): void =>
      useChatStore.getState().addMembers(conversationId, memberIds),
    /** Group only; removes `accountId` — self-removal (leave) is always allowed, removing someone
     *  else requires being the group's owner. */
    removeMember: (conversationId: string, accountId: string): void =>
      useChatStore.getState().removeMember(conversationId, accountId),
    /** Convenience: leave a group (remove myself). */
    leaveGroup: (conversationId: string): void => useChatStore.getState().leaveGroup(conversationId),
    /** Send into an already-open conversation (dm or group) by its id. */
    send: (conversationId: string, text: string): void => useChatStore.getState().sendMessage(conversationId, text),
    /** All of my conversations (DMs + groups), newest activity first. */
    getThreads: (): ChatSession[] => useChatStore.getState().sessions,
    getUnreadCount: (): number =>
      useChatStore.getState().sessions.reduce((n, s) => n + (s.unreadCount ?? 0), 0),
    /** Subscribe to chat-store changes (new messages, thread updates); returns an unsubscribe. */
    subscribe: (cb: () => void): (() => void) => useChatStore.subscribe(cb),
  };

  /** Portable calls (see state/callStore.ts): everything a non-React game reaches through
   *  `window.mygame` in the IIFE build. Media state lives in callStore; conversation ring/accept
   *  signaling stays in chatStore — `leave()` routes through it so the chat service is notified. */
  readonly call = {
    /** Join (or create) a game-room call: room `game:<game>:<room>`, or the conversation call a
     *  host bound onto that room (`bindToRoom`) — both entry paths land in one LiveKit room. */
    joinGameRoom: (game: string, room: string, opts?: CallJoinOpts): Promise<boolean> =>
      useCallStore.getState().joinGameRoom(game, room, opts),
    /** Join a conversation call's media (the chat-side ring/accept flow lives in `mygame.chat`). */
    joinConversation: (conversationId: string, opts?: CallJoinOpts): Promise<boolean> =>
      useCallStore.getState().joinConversation(conversationId, opts),
    /** Leave the current call. Signaling-aware: an active conversation call hangs up through the
     *  chat socket (so the server's call state clears); a game call just drops the media. */
    leave: (): void => {
      const chatState = useChatStore.getState();
      if (chatState.activeCall) chatState.hangup();
      else useCallStore.getState().leave();
    },
    setMic: (on: boolean): Promise<void> => useCallStore.getState().setMic(on),
    setCam: (on: boolean): Promise<void> => useCallStore.getState().setCam(on),
    setScreenShare: (on: boolean): Promise<void> => useCallStore.getState().setScreenShare(on),
    /** Local playback volume for one participant (0..1) — what *I* hear, not what they broadcast. */
    setVolume: (accountId: string, volume: number): void => useCallStore.getState().setVolume(accountId, volume),
    /** Locally mute/unmute one participant's audio (my playback only). */
    setMuted: (accountId: string, muted: boolean): void => useCallStore.getState().setMuted(accountId, muted),
    /** Mount `accountId`'s camera into `el`; returns a detach function. Safe to call before their
     *  video exists — the track attaches the moment it arrives. */
    attachVideo: (accountId: string, el: HTMLElement): (() => void) => useCallStore.getState().attachVideo(accountId, el),
    /** `true` = the host game renders call video itself; the SDK keeps only the audio pipeline. */
    setEmbedded: (embedded: boolean): void => useCallStore.getState().setEmbedded(embedded),
    /** Host: alias `game:<game>:<room>` onto my current conversation call so game-side joiners land
     *  in the same LiveKit room. `label` names the call while the binding lives. */
    bindToRoom: (target: { game: string; room: string; label?: string }): Promise<boolean> =>
      useCallStore.getState().bindToRoom(target),
    /** Release a `bindToRoom` alias when the game ends. The media survives — the call just stops
     *  being that game's lobby, so a later game reusing the room code can't inherit it. */
    unbindRoom: (target: { game: string; room: string }): Promise<boolean> =>
      useCallStore.getState().unbindRoom(target),
    /** Host: push a "come play" invite to every call participant over the data channel. */
    inviteToGame: (invite: { game: string; gameName: string; room: string; url: string }): void =>
      useCallStore.getState().inviteToGame(invite),
    dismissInvite: (): void => useCallStore.getState().dismissInvite(),
    /** Re-join the call this browser was in before a page navigation (init() calls this once). */
    resume: (): Promise<void> => useCallStore.getState().resume(),
    getState: (): MygameCallState => {
      const s = useCallStore.getState();
      return {
        microphoneLabel: s.microphoneLabel,
        inputs: s.inputs,
        status: s.status,
        kind: s.kind,
        callKey: s.callKey,
        conversationId: s.conversationId,
        label: s.label,
        boundGame: s.boundGame,
        participants: s.participants,
        embedded: s.embedded,
        pendingInvite: s.pendingInvite,
        error: s.error,
      };
    },
    /** Subscribe to call-store changes; returns an unsubscribe. */
    subscribe: (cb: () => void): (() => void) => useCallStore.subscribe(cb),
  };

  readonly achievements = {
    /**
     * Grant (idempotently) an achievement for the current game to the player. Fires a toast on a
     * genuinely new unlock (never on a re-grant of one already held). Returns whether it was new.
     */
    grant: async (achievementId: string): Promise<boolean> => {
      if (!this.gameId) return false;
      const result = await grantAchievement(this.gameId, achievementId);
      if (result?.granted) {
        playSound('achievement');
        if (useNotificationPrefsStore.getState().achievementToasts) {
          useToastStore.getState().addToast({
            type: 'achievement',
            title: 'Достижение получено',
            content: achievementId,
            icon: '🏆',
          });
        }
      }
      return result?.granted ?? false;
    },
    /** The player's unlocked achievements across every game. Empty on failure/not logged in. */
    list: async (): Promise<Achievement[]> => (await getAchievements())?.achievements ?? [],
    /** Register this game's achievement display catalog (name/description/icon/colour) so the hub can
     *  render a real showcase for it. Idempotent — call once on boot. No-op with no gameId. */
    registerCatalog: async (achievements: RegisterCatalogRequest['achievements']): Promise<boolean> => {
      if (!this.gameId) return false;
      return (await registerAchievementCatalog(this.gameId, achievements)) !== null;
    },
  };

  readonly profile = {
    /** Avatar/wallpaper/title, shown across every game. Null on failure/not logged in. */
    get: (): Promise<ProfileResponse | null> => getProfile(),
    /** `dataUrl` from `FileReader.readAsDataURL(file)`. Null if rejected (e.g. too large). */
    setAvatar: (dataUrl: string): Promise<string | null> => setAvatar(dataUrl),
    setWallpaper: (dataUrl: string): Promise<string | null> => setWallpaper(dataUrl),
    /** `null` clears it. Rejected if the account hasn't actually unlocked that achievement. */
    setTitle: (ref: TitleAchievementRef): Promise<boolean> => setTitleAchievement(ref),
  };

  readonly stats = {
    /** Stamp a launch of the current game. Called automatically by `init()`; call again if you
     *  re-enter without re-initializing. No-op with no gameId. */
    recordEnter: (): Promise<boolean> => (this.gameId ? recordGameEnter(this.gameId) : Promise.resolve(false)),
    /** The player's per-game playtime + last-played, across every game. Empty on failure/not logged in. */
    getStats: (): Promise<GameStat[]> => getGameStats().then((r) => r?.stats ?? []),
    /** Start the ~30s in-game playtime heartbeat (init() starts it). Idempotent. */
    startHeartbeat: (): void => {
      if (this.gameId) startPlaytimeHeartbeat(this.gameId);
    },
    /** Stop the playtime heartbeat (init's is stopped on logout). */
    stopHeartbeat: (): void => stopPlaytimeHeartbeat(),
  };

  readonly community = {
    /** Newest-first changelog entries for `gameId` (defaults to the current game). Public — no login needed. */
    getChangelog: (gameId?: string): Promise<ChangelogEntry[]> => {
      const id = gameId ?? this.gameId;
      return id ? getChangelog(id) : Promise.resolve([]);
    },
    /** Newest-first discussion threads for `gameId` (defaults to the current game). Public. */
    getThreads: (gameId?: string): Promise<DiscussionThread[]> => {
      const id = gameId ?? this.gameId;
      return id ? getThreads(id) : Promise.resolve([]);
    },
    /** A thread + its posts, oldest first. Null on failure/not found. */
    getThread: (threadId: string, gameId?: string): Promise<{ thread: DiscussionThread; posts: DiscussionPost[] } | null> => {
      const id = gameId ?? this.gameId;
      return id ? getThread(id, threadId) : Promise.resolve(null);
    },
    /** Start a discussion thread for `gameId` (defaults to the current game); `body` seeds its first post. */
    createThread: (title: string, body: string, gameId?: string): Promise<DiscussionThread | null> => {
      const id = gameId ?? this.gameId;
      return id ? createThread(id, title, body) : Promise.resolve(null);
    },
    /** Reply to a thread. */
    createPost: (threadId: string, body: string): Promise<DiscussionPost | null> => createPost(threadId, body),
  };

  readonly ui = {
    showContextMenu: (opts: { x: number; y: number; items: MenuItem[] }): void =>
      useMenuStore.getState().openMenu(opts.x, opts.y, opts.items),
    closeMenu: (): void => useMenuStore.getState().closeMenu(),
    toast: (toast: Omit<ToastData, 'id'>): void => useToastStore.getState().addToast(toast),
  };

  on<E extends keyof MygameEvents>(event: E, cb: (payload: MygameEvents[E]) => void): () => void {
    return this.emitter.on(event, cb);
  }
}

/** The singleton every game and the hub share. */
export const mygame = new MygameClient();
