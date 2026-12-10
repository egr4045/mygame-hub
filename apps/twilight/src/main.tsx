import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { freshAccessToken, mygame } from '@mygame/sdk';
import { Training, readCourse } from './Training';
import { Rules } from './Rules';
import { Table } from './Table';
import { faction, type Mode, type RoomView, type Side } from './types';
import './style.css';

const hub =
  import.meta.env.VITE_HUB_URL ||
  (import.meta.env.DEV ? `http://${location.hostname}:5180` : location.origin);
const root = createRoot(document.getElementById('root')!);
const invited = new URL(location.href).searchParams.get('join')?.trim().toUpperCase() ?? '';
const guestKey = 'twilight.guest';
function guestToken() {
  let token = localStorage.getItem(guestKey);
  if (!token) {
    token =
      'guest.' +
      Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
        n.toString(16).padStart(2, '0'),
      ).join('');
    localStorage.setItem(guestKey, token);
  }
  return token;
}
async function request(
  path: string,
  data?: object,
  signal?: AbortSignal,
): Promise<RoomView | null> {
  const accountToken = mygame.auth.getToken();
  const send = (token: string) =>
    fetch(import.meta.env.BASE_URL + 'api/rooms' + path, {
      method: data ? 'POST' : 'GET',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      ...(data ? { body: JSON.stringify(data) } : {}),
      ...(signal ? { signal } : {}),
    }).catch((error: unknown) => {
      if (signal?.aborted) throw error;
      throw new Error('Не удалось связаться с игровым столом. Проверьте соединение.');
    });
  let res = await send(accountToken ?? guestToken());
  if (res.status === 401 && accountToken) {
    const refreshed = await freshAccessToken();
    if (refreshed) res = await send(refreshed);
  }
  if (res.status === 204) return null;
  const payload = await res.json();
  if (!res.ok) throw new Error(payload.error ?? 'Не удалось открыть стол');
  return payload as RoomView;
}
const modes = {
  classic: {
    title: 'Классическая кампания',
    year: '1945 — 1989',
    spec: '10 ходов · 84 страны',
    desc: 'Все три периода холодной войны и 110 карт расширенного издания.',
  },
  berlin: {
    title: 'Берлинский кризис',
    year: '1948 — 1949',
    spec: '6 раундов · 8 пунктов',
    desc: 'Короткая дуэль за снабжение города и контроль аэродромов.',
  },
};
function App() {
  const account = mygame.auth.getAccount();
  const lastKey = 'twilight.last.' + (account?.accountId ?? 'guest');
  const [last, setLast] = useState(localStorage.getItem(lastKey) ?? '');
  const [room, setRoom] = useState<RoomView | null>(null);
  const [learning, setLearning] = useState<Mode | null>(() => {
    const value = new URL(location.href).searchParams.get('learn');
    return !invited && (value === 'classic' || value === 'berlin') ? value : null;
  });
  const [mode, setMode] = useState<Mode>(learning ?? 'classic');
  function openCourse(value: Mode | null) {
    const url = new URL(location.href);
    if (value) {
      url.searchParams.set('learn', value);
      url.searchParams.delete('join');
    } else url.searchParams.delete('learn');
    history.replaceState(null, '', url);
    setLearning(value);
    if (value) setMode(value);
  }
  const [side, setSide] = useState<Side>('Ussr');
  const [code, setCode] = useState(invited);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const lock = useRef(false);
  const boardCode = room?.code;
  const boardRevision = room?.revision;
  function enter(next: RoomView) {
    setRoom(next);
    setLast(next.code);
    setCopied(false);
    localStorage.setItem(lastKey, next.code);
    const url = new URL(location.href);
    url.searchParams.set('join', next.code);
    history.replaceState(null, '', url);
  }
  async function act(path: string, data: object) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const next = await request(path, data);
      if (next) enter(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ошибка соединения');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    // A bookmarked table reopens only for an existing participant. Guests arriving by invite join explicitly.
    if (!/^[0-9A-F]{10}$/.test(invited) || new URL(location.href).searchParams.has('spectate'))
      return;
    const ctrl = new AbortController();
    void request('/' + invited, undefined, ctrl.signal)
      .then((r) => {
        if (r && !ctrl.signal.aborted) enter(r);
      })
      .catch(() => {});
    return () => ctrl.abort();
    // Initial navigation only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!boardCode || room?.game?.winner) return;
    const ctrl = new AbortController();
    let active = false;
    const timer = setInterval(async () => {
      if (active || lock.current) return;
      active = true;
      try {
        const next = await request(
          '/' + boardCode + '?since=' + boardRevision,
          undefined,
          ctrl.signal,
        );
        if (next && !ctrl.signal.aborted)
          setRoom((prev) =>
            prev?.code === next.code && prev.revision < next.revision ? next : prev,
          );
      } catch (e) {
        if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : 'Соединение прервано');
      } finally {
        active = false;
      }
    }, 1200);
    return () => {
      clearInterval(timer);
      ctrl.abort();
    };
  }, [boardCode, boardRevision, room?.game?.winner]);
  const waiting = !!room && !room.game;
  useEffect(() => {
    if (account)
      mygame.social.setActivity({
        game: 'twilight',
        gameName: 'Сумеречная борьба',
        room: boardCode ?? null,
        joinable: waiting,
      });
  }, [account?.accountId, boardCode, waiting]); // eslint-disable-line react-hooks/exhaustive-deps
  function lobby() {
    setRoom(null);
    setCode('');
    setError('');
    setCopied(false);
    const url = new URL(location.href);
    url.searchParams.delete('join');
    url.searchParams.delete('spectate');
    history.replaceState(null, '', url);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
    } catch {
      setError('Можно скопировать ссылку из адресной строки или передать код стола.');
    }
  }
  return (
    <main className="shell">
      <nav className="mast">
        <a href={hub} aria-label="Вернуться в GAMEHUB">
          <span className="logo" aria-hidden="true">
            ◎
          </span>{' '}
          GAMEHUB
        </a>
        <span className="mastDivider">/</span>
        <span>Настольные игры</span>
        {room || learning ? (
          <button
            className="plain right"
            disabled={busy}
            onClick={() => (learning ? openCourse(null) : lobby())}
          >
            ← К выбору партии
          </button>
        ) : (
          <a className="right back" href={hub}>
            В хаб ↗
          </a>
        )}
      </nav>
      {error && (
        <div role="alert" className="error">
          {error}{' '}
          <button className="plain" onClick={() => setError('')} aria-label="Закрыть сообщение">
            ×
          </button>
        </div>
      )}
      {learning ? (
        <Training
          key={learning}
          mode={learning}
          account={account?.accountId ?? 'guest'}
          exit={() => {
            setMode(learning);
            openCourse(null);
          }}
        />
      ) : !room ? (
        <>
          <header className="hero">
            <div className="heroCopy">
              <span className="period">
                Холодная война <i /> 1945—1989
              </span>
              <h1>
                Сумеречная
                <br />
                <em>борьба</em>
              </h1>
              <p>
                Сыграйте за США или СССР. Используйте карты исторических событий, чтобы усилить своё
                влияние или изменить расклад сил в регионе.
              </p>
              <span className="heroMeta">
                Пошаговая стратегия <i /> 2 игрока
              </span>
            </div>
            <figure>
              <img
                src={import.meta.env.BASE_URL + 'airlift.jpg'}
                alt="Жители Берлина наблюдают за самолётом над Темпельхофом"
              />
              <figcaption>
                Берлинский воздушный мост <span>1948</span>
              </figcaption>
            </figure>
          </header>
          <div className="lobbyGrid">
            <section>
              <div className="sectionHead">
                <h2>Выберите кампанию</h2>
              </div>
              <div className="modeList">
                {(['classic', 'berlin'] as const).map((m) => (
                  <button
                    key={m}
                    aria-pressed={mode === m}
                    className={'mode ' + (mode === m ? 'on' : '')}
                    onClick={() => setMode(m)}
                  >
                    <div className="year">
                      {modes[m].year}
                      <i className="radio" />
                    </div>
                    <h3>{modes[m].title}</h3>
                    <p>{modes[m].desc}</p>
                    <small>{modes[m].spec}</small>
                  </button>
                ))}
              </div>
              <Rules mode={mode} />
            </section>
            <section className="newTable">
              <h2>Новая партия</h2>
              <fieldset>
                <legend>Ваша сторона</legend>
                <div className="seg">
                  {(['Ussr', 'Us'] as const).map((s) => (
                    <button key={s} onClick={() => setSide(s)} aria-pressed={side === s}>
                      {faction[s]}
                    </button>
                  ))}
                </div>
              </fieldset>
              <button
                disabled={busy}
                className="primary"
                onClick={() => act('', { mode, side, practice: false })}
              >
                Создать стол <b>→</b>
              </button>
              <button
                disabled={busy}
                className="secondary"
                onClick={() => act('', { mode, side, practice: true })}
              >
                Играть с компьютером
              </button>
              <button className="learnButton" onClick={() => openCourse(mode)}>
                {readCourse(mode, account?.accountId ?? 'guest').started
                  ? 'Продолжить обучение'
                  : 'Начать обучение'}{' '}
                <span aria-hidden="true">→</span>
              </button>
            </section>
          </div>
          <section className="join">
            <div>
              <h2>Войти за стол</h2>
              {last && (
                <button
                  className="link"
                  disabled={busy}
                  onClick={() => act('/' + last, { action: 'join' })}
                >
                  Продолжить партию {last}
                </button>
              )}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void act('/' + code, { action: 'join' });
              }}
            >
              <label>
                Код стола
                <input
                  autoComplete="off"
                  maxLength={10}
                  value={code}
                  placeholder="10 символов"
                  onChange={(e) => setCode(e.target.value.trim().toUpperCase())}
                />
              </label>
              <button disabled={busy || !/^[A-F0-9]{10}$/.test(code)}>Войти →</button>
            </form>
          </section>
        </>
      ) : room.game ? (
        <Table
          key={room.code}
          room={room}
          busy={busy}
          move={(key) =>
            void act('/' + room.code, { action: 'move', revision: room.revision, key })
          }
        />
      ) : (
        <section className="waiting">
          <small>{modes[room.mode].title}</small>
          <h1>Стол для двоих</h1>
          <p>
            Вы играете за {faction[room.me]}. Передайте сопернику ссылку или код. Партия начнётся,
            когда он займёт второе место.
          </p>
          <output>{room.code}</output>
          <button className="primary" onClick={copy}>
            {copied ? 'Ссылка скопирована' : 'Скопировать приглашение'}
          </button>
          <Rules mode={room.mode} />
        </section>
      )}
      <footer>
        <span>GAMEHUB · Сумеречная борьба</span>
        <span>{room ? 'Стол ' + room.code : 'Фото · ВВС США'}</span>
      </footer>
    </main>
  );
}
async function start() {
  const url = new URL(location.href);
  const pt = url.searchParams.get('pt');
  if (import.meta.env.VITE_HUB_URL) mygame.configure({ hubUrl: hub });
  if (pt) {
    url.searchParams.delete('pt');
    history.replaceState(null, '', url);
    const session = await mygame.auth.loginWithToken(pt);
    if (!session) throw new Error('Ссылка для входа устарела. Откройте игру через хаб ещё раз.');
  }
  if (mygame.auth.getAccount()) mygame.init('twilight');
  root.render(<App />);
}
void start().catch((e) =>
  root.render(
    <main className="shell">
      <p role="alert">
        {e instanceof Error && /[А-Яа-яЁё]/.test(e.message)
          ? e.message
          : 'Не удалось открыть игру. Проверьте соединение и попробуйте ещё раз.'}
      </p>
      <a href={hub}>Вернуться в хаб</a>
    </main>,
  ),
);
