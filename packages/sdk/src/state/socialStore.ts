/**
 * Social store — the platform-wide friends + presence layer (game-agnostic, Steam-style). Owns the
 * Socket.io connection to the social service and mirrors the server-pushed friends list. Login lives
 * in `platformStore`; here we take the stored account, refresh its token and connect. Your account
 * id doubles as your friend code: others add you by it. The server is authoritative — actions emit
 * and we render whatever `social.friends` comes back.
 */
import { create } from 'zustand';
import { io, type Socket } from 'socket.io-client';
import { social, type Invite, type ProtocolError } from '@mygame/protocol';
import { config } from '../config.js';
import { loadSession, freshAccessToken } from '../authClient.js';

export type SocialStatus = 'idle' | 'connecting' | 'connected' | 'error';

let socket: Socket | null = null;
let connectionAttempt = 0;
const emit = (type: string, payload?: unknown): void => {
  socket?.emit(type, payload ?? {});
};

interface SocialUIState {
  status: SocialStatus;
  me: social.MeEvent | null;
  friends: social.Friend[];
  /** Invites pushed to me by friends ("X invited you to CIVA"). */
  invites: Invite[];
  error: string | null;
  /** The activity I last reported via `setActivity`, tracked client-side (the server never echoes it
   *  back) so "invite a friend to my game" has something to send without the caller re-threading it. */
  myActivity: social.Activity | null;
  /** Notification keys this account has already read, server-authoritative and shared across
   *  devices (see `notification_reads`). The notification center derives read/unread from this. */
  readKeys: string[];

  /** Connect using the stored account (refreshes the access token first). Idempotent. */
  connect: () => Promise<void>;
  disconnect: () => void;
  /** Send a friend request by short friend code (or raw accountId). Resolves with the server's ack
   *  so the caller can show «Код не найден» etc. */
  addByCode: (code: string) => Promise<social.RequestAck>;
  /** Live search for people to add, by display name or friend code (exact code ranked first). Each
   *  result carries my relation to that account so the UI shows add / pending / friend. Empty on
   *  failure or if not connected. */
  search: (query: string) => Promise<social.SearchResult[]>;
  accept: (accountId: string) => void;
  decline: (accountId: string) => void;
  removeFriend: (accountId: string) => void;
  setActivity: (activity: social.Activity) => void;
  /** Mint a join code for a room; resolves to the code (or null on failure). */
  createInvite: (target: social.InviteTarget) => Promise<string | null>;
  /** Push an invite into a friend's presence channel. */
  inviteFriend: (accountId: string, target: social.InviteTarget) => void;
  dismissInvite: (code: string) => void;
  /** Mark notification keys read. Optimistic locally, then persisted server-side so the badge stays
   *  cleared after a reload and on this account's other devices. No-op for already-read keys. */
  markNotificationsRead: (keys: string[]) => void;
  /** Hides presence/activity from `accountId` both ways and rejects new requests from them — doesn't
   *  touch the friendship, so `unblock` alone restores visibility. */
  block: (accountId: string) => Promise<boolean>;
  unblock: (accountId: string) => Promise<boolean>;
  /** Accounts I've blocked (for an unblock list). Empty on failure/timeout. */
  getBlocked: () => Promise<social.BlockedAccount[]>;
}

export const useSocialStore = create<SocialUIState>((set, get) => ({
  status: 'idle',
  me: null,
  friends: [],
  invites: [],
  error: null,
  myActivity: null,
  readKeys: [],

  connect: async () => {
    if (socket?.connected) return;
    set({ status: 'connecting', error: null });
    const prev = loadSession();
    if (!prev) {
      set({ status: 'error', error: 'not logged in' });
      return;
    }
    const attempt = ++connectionAttempt;
    const token = await freshAccessToken();
    if (attempt !== connectionAttempt) return;
    if (!token) {
      set({ status: 'error', error: 'session expired' });
      return;
    }

    socket?.close();
    // path must match the server's custom path (services/social/src/server.ts) — needed so social's
    // socket doesn't collide with chat's or the game lobby's default `/socket.io/` on a shared origin.
    socket = io(config.socialUrl, { path: '/social.io/', auth: { token }, transports: ['websocket'] });

    socket.on('connect', () => {
      set({ status: 'connected', error: null });
      const activity = get().myActivity;
      if (activity) emit(social.C2S.setActivity, { activity });
    });
    socket.on('disconnect', () => set({ status: 'connecting' }));
    socket.on('connect_error', (err: Error) => set({ status: 'error', error: err.message }));

    socket.on(social.S2C.me, (p: social.MeEvent) => set({ me: p }));
    socket.on(social.S2C.friends, (p: social.FriendsEvent) => set({ friends: p.friends }));
    socket.on(social.S2C.invite, (p: social.InviteEvent) =>
      set((s) => ({ invites: [p.invite, ...s.invites.filter((i) => i.code !== p.invite.code)] })),
    );
    // Full set every time (on connect and after any device marks something) — replace, don't merge,
    // so this is also how a mark on another device lands here.
    socket.on(social.S2C.notificationsRead, (p: social.NotificationsReadEvent) => set({ readKeys: p.keys }));
    socket.on(social.S2C.error, (e: ProtocolError) => {
      set({ error: e.message });
      window.setTimeout(() => set((s) => (s.error === e.message ? { error: null } : {})), 3500);
    });
  },

  disconnect: () => {
    connectionAttempt++;
    socket?.close();
    socket = null;
    set({ status: 'idle', me: null, error: null, friends: [], invites: [], myActivity: null, readKeys: [] });
  },

  addByCode: (code) =>
    new Promise<social.RequestAck>((resolve) => {
      if (!socket?.connected) {
        resolve({ error: 'Нет соединения' });
        return;
      }
      // Send as-typed — the server normalises (UPPER for the friend code, exact for a raw accountId).
      socket.emit(social.C2S.request, { code: code.trim() }, (ack: social.RequestAck) => resolve(ack ?? { ok: true }));
    }),
  search: (query) =>
    new Promise<social.SearchResult[]>((resolve) => {
      if (!socket?.connected) {
        resolve([]);
        return;
      }
      socket.emit(social.C2S.search, { query }, (ack: social.SearchAck) => resolve(ack?.results ?? []));
      window.setTimeout(() => resolve([]), 5000); // don't hang the UI if the ack is lost
    }),
  accept: (accountId) => emit(social.C2S.accept, { accountId }),
  decline: (accountId) => emit(social.C2S.decline, { accountId }),
  removeFriend: (accountId) => emit(social.C2S.remove, { accountId }),
  setActivity: (activity) => {
    if (socket?.connected) emit(social.C2S.setActivity, { activity });
    set({ myActivity: activity });
  },

  createInvite: (target) =>
    new Promise<string | null>((resolve) => {
      if (!socket?.connected) {
        resolve(null);
        return;
      }
      socket.emit(social.C2S.createInvite, target, (ack: social.CreateInviteAck) => resolve(ack?.code ?? null));
      window.setTimeout(() => resolve(null), 5000); // don't hang the UI if the ack is lost
    }),
  inviteFriend: (accountId, target) => emit(social.C2S.inviteFriend, { accountId, ...target }),
  dismissInvite: (code) => set((s) => ({ invites: s.invites.filter((i) => i.code !== code) })),

  markNotificationsRead: (keys) => {
    if (keys.length === 0) return;
    let fresh: string[] = [];
    set((s) => {
      const known = new Set(s.readKeys);
      fresh = keys.filter((k) => !known.has(k));
      // Optimistic: the panel must gray out on click, not a round-trip later. The server's echo
      // replaces this with the authoritative set.
      return fresh.length ? { readKeys: [...s.readKeys, ...fresh] } : {};
    });
    if (fresh.length) emit(social.C2S.markNotificationsRead, { keys: fresh });
  },

  block: (accountId) =>
    new Promise<boolean>((resolve) => {
      if (!socket?.connected) {
        resolve(false);
        return;
      }
      socket.emit(social.C2S.block, { accountId }, (ack: social.BlockAck) => resolve(ack?.ok ?? false));
      window.setTimeout(() => resolve(false), 5000);
    }),
  unblock: (accountId) =>
    new Promise<boolean>((resolve) => {
      if (!socket?.connected) {
        resolve(false);
        return;
      }
      socket.emit(social.C2S.unblock, { accountId }, (ack: social.BlockAck) => resolve(ack?.ok ?? false));
      window.setTimeout(() => resolve(false), 5000);
    }),
  getBlocked: () =>
    new Promise<social.BlockedAccount[]>((resolve) => {
      if (!socket?.connected) {
        resolve([]);
        return;
      }
      socket.emit(social.C2S.getBlocked, {}, (ack: social.GetBlockedAck) => resolve(ack?.blocked ?? []));
      window.setTimeout(() => resolve([]), 5000);
    }),
}));
