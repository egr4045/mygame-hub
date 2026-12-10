import { useEffect, useReducer, useRef, useState } from 'react';
import { usePlatformStore } from './platform/platformStore.js';
import {
  useSocialStore,
  useChatStore,
  useCallStore,
  useToastStore,
  getPlatformSettings,
  setCustomSound,
  installGestureUnlock,
  enableTabBadge,
} from '@mygame/sdk';
import { resolveInvite } from './net/inviteClient.js';
import { canJoinGame, routeToInvite } from './platform/inviteRouting.js';
import { applyGameStatusOverrides } from './platform/games.js';
import { AuthScreen } from './screens/AuthScreen.js';
import { HubScreen } from './screens/HubScreen.js';

/** Reads `?invite=CODE` once on load (before any navigation strips it) — null if absent. */
const readInviteCodeFromUrl = (): string | null => new URLSearchParams(window.location.search).get('invite');

const PLATFORM_SETTINGS_CACHE_KEY = 'mygame:platformSettings';

/** Apply admin-controlled platform settings (game-status overrides + custom notification sounds).
 *  Used for both the instantly-applied cached copy and the fresh network copy. */
const applyPlatformSettings = (s: Record<string, string>): void => {
  applyGameStatusOverrides(s.game_status_overrides);
  setCustomSound('message', s.sound_message || null);
  setCustomSound('call', s.sound_call || null);
  setCustomSound('achievement', s.sound_achievement || null);
};

/**
 * Top-level router for the mygame hub:
 *   not logged in  -> AuthScreen
 *   logged in      -> HubScreen (the launcher/library; each game opens on its own origin)
 *
 * The social and chat connections (game-agnostic friends/presence/DMs) open once we have an account.
 * HubScreen renders the SDK widgets inside the hub layout.
 */
export const App = (): JSX.Element => {
  const account = usePlatformStore((s) => s.account);
  const accountId = account?.accountId;
  const [inviteCode] = useState(readInviteCodeFromUrl);
  const invites = useSocialStore((s) => s.invites);
  const seenInvites = useRef<Set<string>>(new Set());
  const [, forceRender] = useReducer((x: number) => x + 1, 0);

  useEffect(() => {
    usePlatformStore.getState().restore();
    // The hub owns its own tab chrome: (N) unread title/favicon badge + ring flash. Embedded games
    // never get this (badge is host-opt-in). Gesture unlock lets a pending ringtone start on the
    // first click/keypress despite the autoplay policy.
    installGestureUnlock();
    enableTabBadge();
  }, []);

  // Drop the instant boot skeleton (index.html) once React has mounted and painted the real shell —
  // this effect runs after the first commit, so there's no white flash between them.
  useEffect(() => {
    const el = document.getElementById('boot-splash');
    if (!el) return;
    el.classList.add('bs-hide');
    const t = window.setTimeout(() => el.remove(), 400);
    return () => window.clearTimeout(t);
  }, []);

  // Public platform settings (admin-controlled): game-status overrides + custom notification sounds.
  // Apply a cached copy immediately (so game statuses/sounds are right on the first paint after a
  // reload, with no network wait), then revalidate from the network and cache the fresh copy.
  useEffect(() => {
    try {
      const cached = localStorage.getItem(PLATFORM_SETTINGS_CACHE_KEY);
      if (cached) applyPlatformSettings(JSON.parse(cached) as Record<string, string>);
    } catch {
      /* no/!parseable cache — the network fetch below fills it */
    }
    void getPlatformSettings().then((s) => {
      applyPlatformSettings(s);
      try {
        localStorage.setItem(PLATFORM_SETTINGS_CACHE_KEY, JSON.stringify(s));
      } catch {
        /* storage full/blocked — cache just won't warm */
      }
      forceRender();
    });
  }, []);

  // A friend's pushed game invite → a prominent Steam-style bottom-right toast with Join/Later
  // (the 🔔 bell alone was too easy to miss). Each code toasts once.
  useEffect(() => {
    for (const inv of invites) {
      if (seenInvites.current.has(inv.code)) continue;
      seenInvites.current.add(inv.code);
      if (!canJoinGame(inv.game)) {
        useToastStore.getState().addToast({ type: 'system', title: inv.gameName, content: 'Игра пока недоступна.' });
        continue;
      }
      useToastStore.getState().addToast({
        type: 'invite',
        title: `${inv.inviterName} зовёт в игру`,
        content: inv.gameName,
        icon: '🎮',
        duration: 20000,
        onClick: () => void routeToInvite(inv),
        actions: [
          { label: 'Присоединиться', primary: true, onClick: () => void routeToInvite(inv) },
          { label: 'Позже', onClick: () => useSocialStore.getState().dismissInvite(inv.code) },
        ],
      });
    }
  }, [invites]);

  useEffect(() => {
    if (accountId) {
      void useSocialStore.getState().connect();
      void useChatStore.getState().connect();
      // Portable calls: the hub never calls mygame.init(), so trigger the post-navigation call
      // resume explicitly (game→hub direction; chatStore re-registers the signaling on connect).
      void useCallStore.getState().resume();
    } else {
      useSocialStore.getState().disconnect();
      useChatStore.getState().disconnect();
    }
  }, [accountId]);

  // Revive the sockets when the tab comes back to the foreground or the network returns — a phone
  // that slept for a while kills the websockets, and socket.io's own reconnect reuses the stale
  // (15-min) access token so it can't re-auth. connect() mints a fresh token and a fresh socket, so
  // the user never has to reload. Idempotent — connect() no-ops while already connected.
  useEffect(() => {
    if (!accountId) return;
    const revive = (): void => {
      if (document.visibilityState !== 'visible') return;
      if (useSocialStore.getState().status !== 'connected') void useSocialStore.getState().connect();
      if (useChatStore.getState().status !== 'connected') void useChatStore.getState().connect();
      void useCallStore.getState().resume();
    };
    document.addEventListener('visibilitychange', revive);
    window.addEventListener('online', revive);
    // pageshow fires when a page is restored from the bfcache (common on mobile tab switches).
    window.addEventListener('pageshow', revive);
    return () => {
      document.removeEventListener('visibilitychange', revive);
      window.removeEventListener('online', revive);
      window.removeEventListener('pageshow', revive);
    };
  }, [accountId]);

  // A `?invite=CODE` deep link auto-joins once we have an account (logging in first if needed —
  // AuthScreen renders below until then). Strips the param either way so a refresh doesn't retrigger.
  useEffect(() => {
    if (!accountId || !inviteCode) return;
    let active = true;
    void (async () => {
      const url = new URL(window.location.href);
      url.searchParams.delete('invite');
      window.history.replaceState({}, '', url);

      const invite = await resolveInvite(inviteCode);
      if (!active) return;
      if (!invite) {
        useToastStore.getState().addToast({
          type: 'system',
          title: 'Приглашение',
          content: 'Приглашение не найдено или истекло.',
          icon: '✉️',
        });
        return;
      }
      await routeToInvite(invite);
    })();
    return () => { active = false; };
  }, [accountId, inviteCode]);

  return account ? <HubScreen /> : <AuthScreen />;
};
