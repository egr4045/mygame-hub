import { useEffect, useState } from 'react';
import { mg, mygame, type MygameAccount } from '@mygame/sdk';
import type { ChangelogEntry, DiscussionThread, GameStat } from '@mygame/sdk';
import { Studio, studioHref, studioRoomFromUrl } from './studio/Studio.js';

const GAME_ID = 'example-game';
const hubUrl = import.meta.env.VITE_HUB_URL;
if (hubUrl) mygame.configure({ hubUrl });
const HUB_ORIGIN = hubUrl || (import.meta.env.DEV
  ? `http://${window.location.hostname}:5180`
  : window.location.origin);

const card: React.CSSProperties = {
  background: mg.surface,
  border: `1px solid ${mg.border}`,
  borderRadius: mg.rMd,
  padding: 24,
};

const button: React.CSSProperties = {
  background: mg.accent,
  color: mg.text,
  border: 'none',
  borderRadius: mg.rSm,
  padding: '10px 20px',
  fontWeight: 600,
  cursor: 'pointer',
};

/** Whether the URL carries an unconsumed handoff token right now (checked once, before it's stripped). */
const hasPendingHandoff = (): boolean =>
  typeof window !== 'undefined' && new URL(window.location.href).searchParams.has('pt');

export const App = (): JSX.Element => {
  // A `?pt=` handoff always wins over whatever session (possibly a stale/different account) is
  // already on this origin — seeding `account` from it here would let the SDK bootstrap effect
  // below fire on that stale session before the handoff below has a chance to correct it.
  const [account, setAccount] = useState<MygameAccount | null>(() => (hasPendingHandoff() ? null : mygame.auth.getAccount()));
  const [entering, setEntering] = useState(hasPendingHandoff);
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);
  const [joinable, setJoinable] = useState(false);
  const [stats, setStats] = useState<GameStat[]>([]);
  const [changelog, setChangelog] = useState<ChangelogEntry[]>([]);
  const [threads, setThreads] = useState<DiscussionThread[]>([]);
  const [wonMessage, setWonMessage] = useState<string | null>(null);

  // Handoff from the hub (`?pt=<token>`): redeem it for a session on this origin as the same
  // platform account (the auth service verifies the token itself — see `mygame.auth.loginWithToken`),
  // then strip the token from the URL so it never lingers in history.
  useEffect(() => {
    const url = new URL(window.location.href);
    const pt = url.searchParams.get('pt');
    if (!pt) return;
    url.searchParams.delete('pt');
    window.history.replaceState({}, '', url.toString());
    void mygame.auth.loginWithToken(pt).then((session) => {
      if (session) setAccount(mygame.auth.getAccount());
      else setAuthError('Ссылка для входа устарела. Откройте игру из хаба ещё раз или войдите ниже.');
      setEntering(false);
    });
  }, []);

  // Bootstrap the SDK once we have an account. In dev this needs no options — the SDK's own
  // defaults already point at each platform service's local port. A deployed game passes
  // `{ hubUrl: '...' }` (e.g. via VITE_HUB_URL) so one build works against any hub.
  useEffect(() => {
    if (!account || initialized) return;
    mygame.init(GAME_ID);
    setInitialized(true);
  }, [account, initialized]);

  useEffect(() => {
    if (!initialized) return;
    void mygame.stats.getStats().then(setStats);
    void mygame.community.getChangelog().then(setChangelog);
    void mygame.community.getThreads().then(setThreads);

    // Register this game's achievement catalog so the hub renders a real showcase for it (locked +
    // unlocked, with descriptions). Idempotent — safe to call on every boot.
    void mygame.achievements.registerCatalog([
      { achievementId: 'first_win', name: 'Первая победа', description: 'Выиграйте свой первый раунд в Example Game.', icon: '🥇', color: '#ffd700' },
      { achievementId: 'explorer', name: 'Исследователь', description: 'Загляните во все разделы демо-игры.', icon: '🧭', color: '#66c0f4' },
      { achievementId: 'persistent', name: 'Упорство', description: 'Зайдите в игру пять дней подряд.', icon: '🔥', color: '#ff8c42' },
    ]);

    mygame.social.setActivity({
      game: GAME_ID,
      gameName: 'Example Game',
      room: null,
      joinable: false,
    });
  }, [initialized]);

  const handleLogin = async (): Promise<void> => {
    if (!displayNameInput.trim() || !passwordInput) return;
    setAuthError(null);
    try {
      await mygame.auth.login(displayNameInput.trim(), passwordInput);
      setAccount(mygame.auth.getAccount());
    } catch {
      setAuthError('Неверный логин или пароль');
    }
  };

  const handleRegister = async (): Promise<void> => {
    if (!displayNameInput.trim() || !passwordInput) return;
    setAuthError(null);
    try {
      await mygame.auth.register(displayNameInput.trim(), passwordInput);
      setAccount(mygame.auth.getAccount());
    } catch {
      setAuthError('Имя уже занято или ошибка регистрации');
    }
  };

  const handleWin = async (): Promise<void> => {
    const granted = await mygame.achievements.grant('first_win');
    setWonMessage(granted ? 'Новое достижение открыто! Проверь тост в углу.' : 'Уже получено раньше — открой один раз в другой игре, чтобы увидеть тост.');
    setStats(await mygame.stats.getStats());
  };

  const toggleJoinable = (next: boolean): void => {
    setJoinable(next);
    mygame.social.setActivity({
      game: GAME_ID,
      gameName: 'Example Game',
      room: next ? 'demo-room' : null,
      joinable: next,
    });
  };

  const myStat = stats.find((s) => s.gameId === GAME_ID);
  const search = new URLSearchParams(window.location.search);
  const studio = (search.get('studio') === '1' || !!studioRoomFromUrl(search)) && (account || !search.has('signIn'));

  if (entering) return <main className="game-arrival" role="status">Входим в игру…</main>;
  if (studio && (account || !authError)) return <Studio account={account} signIn={studioHref({ signIn: true })} />;

  if (!account) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: mg.surfaceDeep, color: mg.text, fontFamily: mg.font }}>
        <div style={{ ...card, width: 360, textAlign: 'center' }}>
          <h1 style={{ fontSize: 20, marginBottom: 8 }}>Example Game</h1>
          <p style={{ color: mg.textMuted, fontSize: 13, marginBottom: 24 }}>Войдите, чтобы попробовать @mygame/sdk</p>
          <input
            placeholder="Ваше имя"
            value={displayNameInput}
            onChange={(e) => setDisplayNameInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void handleLogin()}
            style={{ width: '100%', boxSizing: 'border-box', background: mg.surfaceDeep, border: `1px solid ${mg.border}`, borderRadius: mg.rSm, padding: '10px 12px', color: mg.text, marginBottom: 12 }}
          />
          <input
            type="password"
            placeholder="Пароль"
            value={passwordInput}
            onChange={(e) => setPasswordInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void handleLogin()}
            style={{ width: '100%', boxSizing: 'border-box', background: mg.surfaceDeep, border: `1px solid ${mg.border}`, borderRadius: mg.rSm, padding: '10px 12px', color: mg.text, marginBottom: 12 }}
          />
          {authError && <p style={{ color: mg.danger, fontSize: 12, marginBottom: 12 }}>{authError}</p>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => void handleLogin()} style={{ ...button, flex: 1 }}>Войти</button>
            <button onClick={() => void handleRegister()} style={{ ...button, flex: 1, background: mg.surfaceRaised }}>Регистрация</button>
          </div>
          <a style={{ display: 'block', marginTop: 16, color: mg.accent }} href={studioHref()}>Открыть Киноклуб</a>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: mg.surfaceDeep, color: mg.text, fontFamily: mg.font, padding: '40px 5%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 32 }}>
        <div>
          <h1 style={{ fontSize: 28, margin: 0 }}>Example Game</h1>
          <p style={{ color: mg.textMuted, fontSize: 13, margin: '4px 0 0' }}>Живой пример использования @mygame/sdk — {account.displayName}</p>
        </div>
        <nav style={{ display: 'flex', gap: 16, fontSize: 13 }}>
          <a href={studioHref()} style={{ color: mg.accent }}>Киноклуб</a>
          <a href={HUB_ORIGIN} style={{ color: mg.accent }}>← Назад в Хаб</a>
        </nav>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 24 }}>
        <div style={card}>
          <h2 style={{ fontSize: 14, textTransform: 'uppercase', color: mg.textMuted, marginTop: 0 }}>Достижения</h2>
          <p style={{ fontSize: 13, color: mg.textMuted }}><code>mygame.achievements.grant(id)</code> — идемпотентно, тост показывается автоматически.</p>
          <button onClick={() => void handleWin()} style={button}>🏆 Одержать победу</button>
          {wonMessage && <p style={{ fontSize: 12, color: mg.positive, marginTop: 12 }}>{wonMessage}</p>}
        </div>

        <div style={card}>
          <h2 style={{ fontSize: 14, textTransform: 'uppercase', color: mg.textMuted, marginTop: 0 }}>Активность и присутствие</h2>
          <p style={{ fontSize: 13, color: mg.textMuted }}><code>mygame.social.setActivity(...)</code> — друзья видят, во что вы играете; хаб показывает открытые лобби.</p>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input type="checkbox" checked={joinable} onChange={(e) => toggleJoinable(e.target.checked)} />
            Открыто для друзей (комната "demo-room")
          </label>
        </div>

        <div style={card}>
          <h2 style={{ fontSize: 14, textTransform: 'uppercase', color: mg.textMuted, marginTop: 0 }}>Чат и друзья</h2>
          <p style={{ fontSize: 13, color: mg.textMuted }}>Оверлей (тосты, меню, чат, друзья) монтируется сам при <code>mygame.init()</code>.</p>
          <button onClick={() => mygame.chat.open()} style={button}>💬 Открыть чат</button>
        </div>

        <div style={card}>
          <h2 style={{ fontSize: 14, textTransform: 'uppercase', color: mg.textMuted, marginTop: 0 }}>Время в игре</h2>
          <p style={{ fontSize: 13, color: mg.textMuted }}><code>mygame.init()</code> уже отправляет heartbeat каждые ~30с, пока вкладка открыта.</p>
          <div style={{ fontSize: 20, fontWeight: 700 }}>{myStat?.secondsPlayed ?? 0} сек</div>
        </div>

        <div style={card}>
          <h2 style={{ fontSize: 14, textTransform: 'uppercase', color: mg.textMuted, marginTop: 0 }}>Ченжлог</h2>
          <p style={{ fontSize: 13, color: mg.textMuted }}><code>mygame.community.getChangelog()</code></p>
          {changelog.length === 0 ? (
            <div style={{ fontSize: 13, color: mg.textMuted }}>Пока пусто.</div>
          ) : (
            changelog.map((e) => <div key={e.id} style={{ fontSize: 13, marginBottom: 8 }}>{e.version}: {e.title}</div>)
          )}
        </div>

        <div style={card}>
          <h2 style={{ fontSize: 14, textTransform: 'uppercase', color: mg.textMuted, marginTop: 0 }}>Обсуждения</h2>
          <p style={{ fontSize: 13, color: mg.textMuted }}><code>mygame.community.getThreads()</code></p>
          {threads.length === 0 ? (
            <div style={{ fontSize: 13, color: mg.textMuted }}>Пока нет тем.</div>
          ) : (
            threads.map((t) => <div key={t.id} style={{ fontSize: 13, marginBottom: 8 }}>{t.title} · {t.replyCount} ответ(ов)</div>)
          )}
        </div>
      </div>
    </div>
  );
};
