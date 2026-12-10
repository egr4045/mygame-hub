import { Bell, MessagesSquare, PanelsTopLeft, Users, UserRound, type LucideIcon } from 'lucide-react';
/**
 * Mobile hub shell. Rendered by <HubScreen/> in place of the desktop layout when `useIsMobile()` is
 * true (see HubScreen.tsx). A full-viewport column: a slim app bar (wordmark + notifications bell +
 * avatar), a scrollable content area that swaps by the active bottom tab, and a fixed 3-tab bottom
 * bar (Игры / Друзья / Профиль). All the game/social/overlay logic is the shared SDK stores and hub
 * registries — this file only lays them out for a phone.
 */
import { useState } from 'react';
import {
  useSocialStore,
  useChatStore,
  useMissedCallsStore,
  ChatWidget,
  CallView,
  GameInviteModal,
  ContextMenu,
  ToastContainer,
  SocialDndProvider,
  NotificationCenter,
  useNotificationUnreadCount,
} from '@mygame/sdk';
import { canJoinGame, routeCallInvite, routeToInvite } from '../platform/inviteRouting.js';
import { MobileGamesTab } from './MobileGamesTab.js';
import { MobileFriendsTab } from './MobileFriendsTab.js';
import { MobileProfileTab } from './MobileProfileTab.js';

type MobileTab = 'games' | 'friends' | 'profile';

const TABS: { id: MobileTab; label: string; icon: LucideIcon }[] = [
  { id: 'games', label: 'Игры', icon: PanelsTopLeft },
  { id: 'friends', label: 'Друзья', icon: Users },
  { id: 'profile', label: 'Профиль', icon: UserRound },
];

export const MobileHub = (): JSX.Element => {
  const me = useSocialStore((s) => s.me);

  const [tab, setTab] = useState<MobileTab>('games');
  const [bellOpen, setBellOpen] = useState(false);

  // Same selector as the desktop bell and the tab badge — see the comment in HubScreen.
  const notificationCount = useNotificationUnreadCount();
  const allMissed = useMissedCallsStore((s) => s.missed);
  const unreadMessages = useChatStore((s) => s.sessions.reduce((n, x) => n + (x.unreadCount ?? 0), 0));
  // Server call-log rows already count as unread; only busy-line misses need adding on top.
  const totalUnread = unreadMessages + allMissed.filter((m) => m.busy && !m.seen).length;

  return (
    <SocialDndProvider>
      <div className="mhub-root mygame-fade-in">
        {/* App bar */}
        <div className="mhub-appbar">
          <span className="hub-wordmark">GAMEHUB</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button className="mhub-iconbtn" aria-label="Мессенджер" onClick={() => useChatStore.getState().toggleChat()}>
              <MessagesSquare size={19} aria-hidden="true" />
              {totalUnread > 0 && <span className="mhub-badge">{totalUnread}</span>}
            </button>
            <button
              className="mhub-iconbtn"
              aria-label="Уведомления"
              onClick={(e) => {
                e.stopPropagation();
                setBellOpen((o) => !o);
              }}
            >
              <Bell size={18} aria-hidden="true" />
              {notificationCount > 0 && <span className="mhub-badge">{notificationCount}</span>}
            </button>
            <button className="mhub-iconbtn" aria-label="Профиль" onClick={() => setTab('profile')} style={{ overflow: 'hidden' }}>
              {me?.avatarIcon ? (
                <img src={me.avatarIcon} alt="" style={{ width: 30, height: 30, borderRadius: '50%', objectFit: 'cover' }} />
              ) : (
                <UserRound size={18} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Content */}
        <div key={tab} className="mhub-content hub-detail-motion">
          {tab === 'games' && <MobileGamesTab />}
          {tab === 'friends' && <MobileFriendsTab />}
          {tab === 'profile' && <MobileProfileTab />}
        </div>

        {/* Bottom tab bar */}
        <nav className="mhub-tabbar" aria-label="Разделы хаба" style={{ '--tab-index': TABS.findIndex(t => t.id === tab) } as React.CSSProperties}>
          {TABS.map((t) => (
            <button key={t.id} className="mhub-tab" aria-current={tab === t.id ? 'page' : undefined} data-active={tab === t.id} onClick={() => setTab(t.id)}>
              <t.icon className="mhub-tab-icon" size={19} aria-hidden="true" />
              <span>{t.label}</span>
            </button>
          ))}
        </nav>

        {/* Global overlays (chat, calls, menus, toasts) — the floating desktop FriendsWidget is
            intentionally omitted; the Друзья tab is its mobile replacement. */}
        {/* Full-width sheet under the app bar — 360px would overflow a phone. */}
        <NotificationCenter
          canJoinGame={canJoinGame}
          open={bellOpen}
          onClose={() => setBellOpen(false)}
          anchor={{ top: 56, right: 8 }}
          onOpenInvite={(code) => {
            const inv = useSocialStore.getState().invites.find((i) => i.code === code);
            if (inv) void routeToInvite(inv);
          }}
        />
        <ChatWidget hideLauncher />
        <CallView />
        <GameInviteModal onJoin={routeCallInvite} canJoinGame={canJoinGame} />
        <ContextMenu />
        <ToastContainer />
      </div>
    </SocialDndProvider>
  );
};
