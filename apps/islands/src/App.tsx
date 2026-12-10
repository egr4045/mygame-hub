import { useSyncExternalStore, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mygame } from '@mygame/sdk';
import { Board, Swatch } from './IslandMap';
import {
  generateBoard,
  generateSeaBoard,
  names,
  resources,
  balancedOpenings,
  yieldAt,
} from './board';
import { Icon, ResourceBadge } from './Symbols';
import { defaults, type Settings } from './commands';
import { colors, costs, type GameView } from './game';
import { useResourceFocus, ResourceControl, Cost } from './ResourceCards';
import { Play } from './Play';
import type { RoomAction, Snapshot } from '../server/rooms';
import { create, gameId, gameName, getRoom, hub, replay, send, Stale } from './network';
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;
const targetFromUrl = () =>
  new URLSearchParams(location.search).get('join')?.trim().toUpperCase() || '';
function updateUrl(code: string) {
  const url = new URL(location.href);
  if (code) url.searchParams.set('join', code);
  else {
    url.searchParams.delete('join');
    url.searchParams.delete('spectate');
  }
  history.replaceState(null, '', url);
}
function Rules({ close }: { close: () => void }) {
  return (
    <div className="veil">
      <section className="modal rules" role="dialog" aria-modal="true">
        <div className="section-title">
          <h2>Как играть</h2>
          <button aria-label="Закрыть" onClick={close}>
            ×
          </button>
        </div>
        <p>
          Поставьте два поселения и две дороги по очереди, во втором круге — в обратном порядке.
          Второе поселение сразу приносит стартовые ресурсы.
        </p>
        <h3>Добыча</h3>
        <p>
          Бросок двух кубиков приносит ресурсы всем постройкам у гексов с выпавшим числом. Поселение
          получает одну карту, город — две. Нажмите на гекс, чтобы узнать, сколько сочетаний кубиков
          дают его число и что означают точки.
        </p>
        <h3>Строительство и обмен</h3>
        <div className="rules-costs">
          {(
            [
              ['road', 'Дорога'],
              ['settlement', 'Поселение'],
              ['city', 'Город'],
              ['buy', 'Карта развития'],
              ['ship', 'Корабль'],
            ] as const
          ).map(([kind, label]) => (
            <div key={kind}>
              <Icon name={kind} />
              <span>{label}</span>
              <Cost cost={costs[kind]} />
            </div>
          ))}
        </div>
        <div className="rules-symbol">
          <span className="sample sample-settlement" aria-hidden="true" />
          Свободная вершина для постройки
        </div>
        <div className="rules-symbol">
          <span className="sample sample-road" aria-hidden="true" />
          Доступный участок дороги или морского пути
        </div>
        <p>
          Нажмите на отмеченное ребро, чтобы проложить дорогу. Если на берегу доступны и дорога, и
          корабль, выберите постройку. Оставляйте свободную вершину между поселениями. Банк меняет
          4:1. Поселение в порту открывает обмен 3:1 или 2:1 для указанного ресурса. С игроками цену
          определяете вы.
        </p>
        <h3>Семёрка и победа</h3>
        <p>
          Превысившие лимит руки сбрасывают половину ресурсов с округлением вниз. Затем активный
          игрок блокирует гекс и забирает случайную карту у соседа. Рыцаря можно сыграть до броска.
        </p>
        <p>
          Поселение даёт одно очко, город — два. Непрерывная дорога от пяти отрезков и армия от трёх
          разыгранных рыцарей приносят по два очка. Достигните цели в свой обычный ход, включая
          скрытые победные карты.
        </p>
        <h3>Мореходы</h3>
        <p>
          В сценарии «К новым берегам» вы начинаете на главном острове. Корабль стоит древесину и
          шерсть. Соединяйте корабли и дороги через своё поселение. Раз в ход можно переставить
          крайний корабль открытого пути. Первое поселение на каждом новом острове приносит ещё два
          очка. Пират блокирует корабли у своего гекса, а золотая жила даёт ресурс на выбор.
        </p>
        <p>
          В Rush после расстановки все действуют одновременно. Кубики бросаются по таймеру или
          общему голосованию. На семёрке все ждут сбросов, затем строительство возобновляется.
        </p>
        <p>
          За большим столом можно заранее запросить строительство после чужого хода. В этой фазе
          разрешены постройки и покупка развития.
        </p>
      </section>
    </div>
  );
}
function SettingsPanel({
  settings: s,
  set,
  start,
  busy,
  join,
}: {
  settings: Settings;
  set: (s: Settings) => void;
  start: (practice: boolean) => void;
  busy: boolean;
  join: (code: string) => void;
}) {
  const [code, setCode] = useState('');
  const [seedText, setSeedText] = useState('');
  const opening = useMemo(() => {
    const b = generateLobbyBoard(s),
      n = s.seats <= 4 ? 4 : s.seats <= 6 ? 6 : 8;
    const pair = balancedOpenings(b, n)![0];
    return yieldAt(b, pair[0]) + yieldAt(b, pair[1]);
  }, [s]);
  return (
    <aside className="side setup">
      <div className="eyebrow">Лобби</div>
      <h2>Собрать стол</h2>
      <fieldset disabled={busy}>
        <label className="field-name">Режим</label>
        <div className="tabs modes">
          {(['classic', 'rush', 'sea'] as const).map((mode) => (
            <button
              key={mode}
              className={s.mode === mode ? 'chosen' : ''}
              onClick={() =>
                set(
                  defaults(
                    s.seed,
                    mode === 'sea' ? Math.max(3, Math.min(6, s.seats)) : s.seats,
                    mode,
                  ),
                )
              }
            >
              {mode === 'classic' ? 'Классика' : mode === 'sea' ? 'Мореходы' : 'Rush'}
            </button>
          ))}
        </div>
        <label className="field-name">Игроки</label>
        <div className="seat-options">
          {[2, 3, 4, 5, 6, 7, 8].map((n) => (
            <button
              key={n}
              disabled={s.mode === 'sea' && (n < 3 || n > 6)}
              aria-pressed={s.seats === n}
              onClick={() => set(defaults(s.seed, n, s.mode))}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="summary-row">
          <span>Цель партии</span>
          <strong>{s.target} очков</strong>
        </div>
        <div className="summary-row">
          <span>Карта</span>
          <strong>{generateLobbyBoard(s).tiles.length} гексов</strong>
        </div>
        <details>
          <summary>Баланс и номер карты</summary>
          <p>
            Для всех мест есть совместимый старт с одинаковой суммой точек ({opening}) и как минимум
            четырьмя видами ресурсов. Итог зависит от выбранных поселений.
          </p>
          <label htmlFor="seed-input">Номер карты</label>
          <div className="join-code">
            <input
              id="seed-input"
              maxLength={8}
              placeholder={s.seed.toString(16).toUpperCase()}
              value={seedText}
              onChange={(e) => setSeedText(e.target.value.toUpperCase())}
            />
            <button
              disabled={!/^[A-F0-9]{1,8}$/.test(seedText)}
              onClick={() => {
                set({ ...s, seed: parseInt(seedText, 16) });
                setSeedText('');
              }}
            >
              Открыть
            </button>
          </div>
        </details>
        <details>
          <summary>Настройки партии</summary>
          {s.seats <= 4 && (
            <label>
              Числа на поле
              <select
                value={s.layout ?? 'random'}
                onChange={(e) => set({ ...s, layout: e.target.value as 'random' | 'spiral' })}
              >
                <option value="spiral">Классическая спираль</option>
                <option value="random">Случайные числа</option>
              </select>
            </label>
          )}
          {s.mode === 'rush' && (
            <label>
              Интервал бросков
              <select value={s.interval} onChange={(e) => set({ ...s, interval: +e.target.value })}>
                {[5, 8, 12, 20, 30].map((n) => (
                  <option key={n} value={n}>
                    {n} с
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Очки для победы
            <input
              aria-label="Очки для победы"
              type="number"
              min="3"
              max="20"
              value={s.target}
              onChange={(e) => set({ ...s, target: +e.target.value })}
            />
          </label>
          <label>
            Лимит руки
            <input
              aria-label="Лимит руки"
              type="number"
              min="3"
              max="20"
              value={s.discard}
              onChange={(e) => set({ ...s, discard: +e.target.value })}
            />
          </label>
          <label>
            Время хода
            <select value={s.seconds} onChange={(e) => set({ ...s, seconds: +e.target.value })}>
              {[0, 30, 60, 90, 120].map((v) => (
                <option key={v} value={v}>
                  {v ? v + ' секунд' : 'Без таймера'}
                </option>
              ))}
            </select>
          </label>
          <label>
            Сбалансированные кубики
            <input
              type="checkbox"
              checked={s.balanced}
              onChange={(e) => set({ ...s, balanced: e.target.checked })}
            />
          </label>
          <label>
            Дружелюбный разбойник
            <input
              type="checkbox"
              checked={s.friendly}
              onChange={(e) => set({ ...s, friendly: e.target.checked })}
            />
          </label>
        </details>
        <button className="primary create" onClick={() => start(false)}>
          Создать комнату <span>→</span>
        </button>
        <button className="practice" onClick={() => start(true)}>
          Играть с ботами
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            join(code);
          }}
        >
          <label htmlFor="room-code">Войти по коду</label>
          <div className="join-code">
            <input
              id="room-code"
              value={code}
              maxLength={6}
              placeholder="Код комнаты"
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
            <button disabled={code.length !== 6} aria-label="Войти по коду">
              →
            </button>
          </div>
        </form>
      </fieldset>
    </aside>
  );
}
export function App() {
  const resourceFocus = useResourceFocus();
  const [s, setSettings] = useState(() => defaults(seed())),
    [room, setRoom] = useState<Snapshot | null>(null),
    [code, setCode] = useState(targetFromUrl),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState(''),
    [rules, setRules] = useState(false),
    [copied, setCopied] = useState(false);
  const friends = useSyncExternalStore(mygame.social.subscribe, mygame.social.getFriends);
  const [showOpenings, setShowOpenings] = useState(false);
  const [frame, setFrame] = useState<number | null>(null),
    [historic, setHistoric] = useState<GameView | null>(null);
  const ref = useRef(room),
    requesting = useRef(false),
    account = mygame.auth.getAccount();
  const resumeKey = 'islands.lastRoom.' + (account?.accountId ?? 'guest');
  const [lastRoom, setLastRoom] = useState(() => localStorage.getItem(resumeKey) ?? '');
  const accept = useCallback(
    (next: Snapshot) => {
      if (ref.current?.code === next.code && ref.current.revision > next.revision) return;
      ref.current = next;
      setRoom(next);
      if (next.seats.some((s) => s.id === next.self)) {
        localStorage.setItem(resumeKey, next.code);
        setLastRoom(next.code);
      }
    },
    [resumeKey],
  );
  const board = useMemo(
    () =>
      s.mode === 'sea'
        ? generateSeaBoard(s.seed, s.seats, s.layout)
        : generateBoard(s.seed, s.seats, s.layout),
    [s.seed, s.seats, s.mode, s.layout],
  );
  const openings = useMemo(() => {
    if (!showOpenings) return [];
    const seats = s.seats <= 4 ? 4 : s.seats <= 6 ? 6 : 8;
    return balancedOpenings(board, seats)?.slice(0, s.seats) ?? [];
  }, [board, s.seats, showOpenings]);
  const busyRef = useRef(false);
  async function run(fn: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErr('');
    try {
      await fn();
    } catch (e) {
      if (e instanceof Stale) accept(e.state);
      setErr(e instanceof Error ? e.message : 'Ошибка подключения.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  const enter = (c: string) => {
    ref.current = null;
    setRoom(null);
    setCode(c);
    updateUrl(c);
    setFrame(null);
    setErr('');
  };
  const leave = () => {
    enter('');
    setHistoric(null);
  };
  const act = (a: RoomAction) =>
    void run(async () => {
      if (!ref.current) return;
      const next = await send(ref.current.code, ref.current.revision, a);
      accept(next);
    });
  useEffect(() => {
    if (!code) return;
    let cancelled = false;
    let autoJoin = true;
    const poll = async () => {
      if (requesting.current || busyRef.current) return;
      requesting.current = true;
      try {
        const current = ref.current;
        let next = await getRoom(code, current?.code === code ? current.revision : -1);
        if (cancelled || !next) return;
        if (
          autoJoin &&
          !new URLSearchParams(location.search).has('spectate') &&
          !next.game &&
          next.seats.length < next.settings.seats &&
          !next.seats.some((s) => s.id === next!.self)
        ) {
          autoJoin = false;
          next = await send(code, next.revision, { type: 'join' });
        }
        if (!cancelled) accept(next);
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : 'Стол недоступен.');
      } finally {
        requesting.current = false;
      }
    };
    void poll();
    const timer = setInterval(() => void poll(), 650);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [accept, code]);
  const joinable = !!room && !room.game && room.seats.length < room.settings.seats,
    accountId = account?.accountId;
  useEffect(() => {
    if (accountId)
      mygame.social.setActivity({ game: gameId, gameName, room: room?.code ?? null, joinable });
  }, [room?.code, joinable, accountId]);
  useEffect(() => {
    if (frame === null || !code) {
      setHistoric(null);
      return;
    }
    let live = true;
    void replay(code, frame)
      .then((g) => {
        if (live) setHistoric(g);
      })
      .catch((e) => {
        if (live) setErr(e.message);
      });
    return () => {
      live = false;
    };
  }, [code, frame]);
  const start = (practice: boolean) =>
    void run(async () => {
      const r = await create(s, practice);
      enter(r.code);
      accept(r);
    });
  const urlForRoom = () => {
    const u = new URL(location.href);
    u.searchParams.delete('pt');
    u.searchParams.delete('call');
    return u.href;
  };
  const share = () =>
    void run(async () => {
      await navigator.clipboard.writeText(urlForRoom());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  const voice = () =>
    void run(async () => {
      if (!account || !room) return;
      if (mygame.call.getState().kind === 'conv' && room.host) {
        if (!(await mygame.call.bindToRoom({ game: gameId, room: room.code, label: gameName })))
          throw Error('Не удалось связать звонок с комнатой.');
      } else if (!(await mygame.call.joinGameRoom(gameId, room.code)))
        throw Error('Не удалось подключиться к голосовой комнате.');
    });
  const g = historic && frame !== null ? historic : room?.game;
  const won = room?.game && room.game.phase === 'won' && room.game.winner === room.game.me;
  useEffect(() => {
    if (accountId && won) void mygame.achievements.grant('first-win');
  }, [accountId, won]);
  return (
    <main className="islands">
      <header>
        <a className="hub-link" href={hub}>
          ‹ GAMEHUB
        </a>
        <div className="wordmark">
          <span className="brand-mark">
            <Icon name="waves" />
          </span>
          Острова
        </div>
        <nav>
          <button onClick={() => setRules(true)}>
            <Icon name="book" />
            Правила
          </button>
          {room && account && <button onClick={voice}>Голос</button>}
          {code && <button onClick={leave}>В лобби</button>}
          {!code && lastRoom && <button onClick={() => enter(lastRoom)}>Вернуться за стол</button>}
        </nav>
      </header>
      {err && (
        <div className="error" role="alert">
          {err}
          <button aria-label="Скрыть ошибку" onClick={() => setErr('')}>
            ×
          </button>
        </div>
      )}
      {code && !room ? (
        <section className="loading">
          <h2>Комната {code}</h2>
          <p>{err ? 'Не удалось открыть стол.' : 'Подключение к столу…'}</p>
          <button onClick={leave}>В лобби</button>
        </section>
      ) : !room ? (
        <div className="lobby-grid">
          <section className="sea preview">
            <div className="sea-heading">
              <span className="eyebrow">Карта стола</span>
              <h1>
                {s.mode === 'rush'
                  ? 'Остров Rush'
                  : s.mode === 'sea'
                    ? 'К новым берегам'
                    : 'Классический остров'}
              </h1>
            </div>
            <Board
              board={board}
              balanced={s.balanced}
              focusResource={resourceFocus.active}
              openings={openings}
            />
            <div className="map-footer">
              <div>
                <small>КАРТА №</small>
                <span>{s.seed.toString(16).toUpperCase().padStart(8, '0')}</span>
              </div>
              <button aria-pressed={showOpenings} onClick={() => setShowOpenings((v) => !v)}>
                {showOpenings ? 'Скрыть старты' : 'Показать равные старты'}
              </button>
              <button onClick={() => setSettings({ ...s, seed: seed() })}>Другой остров</button>
            </div>
          </section>
          <SettingsPanel settings={s} set={setSettings} start={start} busy={busy} join={enter} />
        </div>
      ) : !g ? (
        <div className="lobby-grid">
          <section className="sea preview">
            <div className="sea-heading">
              <span className="eyebrow">Комната {room.code}</span>
              <h1>
                {room.settings.mode === 'rush'
                  ? 'Остров Rush'
                  : room.settings.mode === 'sea'
                    ? 'К новым берегам'
                    : 'Классический остров'}
              </h1>
            </div>
            <Board
              board={generateLobbyBoard(room.settings)}
              balanced={room.settings.balanced}
              focusResource={resourceFocus.active}
            />
            <div className="map-footer">
              <span>{room.settings.target} очков до победы</span>
              <button onClick={share}>{copied ? 'Скопировано' : 'Ссылка на стол'}</button>
            </div>
          </section>
          <aside className="side setup">
            <div className="eyebrow">Код комнаты</div>
            <h2 className="room-code">{room.code}</h2>
            <div className="section-title">
              <h3>За столом</h3>
              <span>
                {room.seats.length} / {room.settings.seats}
              </span>
            </div>
            {room.seats.map((p) => (
              <div key={p.id} className="player">
                <Swatch color={p.color} />
                <span>
                  <b>
                    {p.name}
                    {p.id === room.self ? ' · вы' : ''}
                  </b>
                  <small>{p.bot ? 'Бот' : p.ready ? 'Готов' : 'В лобби'}</small>
                </span>
                {p.bot && room.host && (
                  <button
                    aria-label={'Убрать ' + p.name}
                    onClick={() => act({ type: 'remove', id: p.id })}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
            {room.seats.some((p) => p.id === room.self) && (
              <div className="colors" aria-label="Цвет фигур">
                {colors.map((c, i) => (
                  <button
                    key={c}
                    title={'Цвет ' + (i + 1)}
                    aria-label={'Цвет ' + (i + 1)}
                    disabled={room.seats.some((p) => p.color === i)}
                    style={{ background: c }}
                    onClick={() => act({ type: 'color', color: i })}
                  />
                ))}
              </div>
            )}
            <fieldset disabled={busy}>
              {room.host ? (
                <>
                  {room.seats.length < room.settings.seats && (
                    <button className="practice" onClick={() => act({ type: 'bot' })}>
                      + Добавить бота
                    </button>
                  )}
                  <button
                    className="primary create"
                    disabled={
                      room.seats.length !== room.settings.seats || room.seats.some((p) => !p.ready)
                    }
                    onClick={() => act({ type: 'start' })}
                  >
                    Начать партию →
                  </button>
                </>
              ) : room.seats.some((s) => s.id === room.self) ? (
                <button className="primary" onClick={() => act({ type: 'ready' })}>
                  {room.seats.find((s) => s.id === room.self)?.ready
                    ? 'Отменить готовность'
                    : 'Я готов'}
                </button>
              ) : (
                room.seats.length < room.settings.seats && (
                  <button className="primary" onClick={() => act({ type: 'join' })}>
                    Занять место
                  </button>
                )
              )}
              <button className="practice" onClick={share}>
                {copied ? 'Скопировано' : 'Копировать приглашение'}
              </button>
              {account && (
                <details>
                  <summary>Пригласить друзей хаба</summary>
                  {friends.map((f) => (
                    <button
                      key={f.accountId}
                      onClick={() =>
                        mygame.social.inviteFriend(f.accountId, {
                          game: gameId,
                          gameName,
                          room: room.code,
                          role: 'player',
                        })
                      }
                    >
                      {f.displayName}
                    </button>
                  ))}
                  {!friends.length && <p>Список друзей пуст. Отправьте ссылку на стол.</p>}
                </details>
              )}
              {room.seats.some((s) => s.id === room.self) && (
                <button
                  className="text-button"
                  onClick={() =>
                    void run(async () => {
                      await send(room.code, room.revision, { type: 'leave' });
                      if (lastRoom === room.code) {
                        localStorage.removeItem(resumeKey);
                        setLastRoom('');
                      }
                      leave();
                    })
                  }
                >
                  Покинуть стол
                </button>
              )}
            </fieldset>
          </aside>
        </div>
      ) : (
        <>
          <Play
            g={g}
            move={(command) => act({ type: 'move', command })}
            locked={busy}
            replayMode={frame !== null}
          />
          {room.game?.phase === 'won' && (
            <section className="result">
              <h2>Победитель · {room.game.players[room.game.winner].name}</h2>
              {room.host && (
                <button
                  className="primary"
                  onClick={() => {
                    setFrame(null);
                    act({ type: 'again' });
                  }}
                >
                  Реванш
                </button>
              )}
              <button onClick={() => setFrame(frame === null ? 0 : null)}>
                {frame === null ? 'Повтор партии' : 'Вернуться к итогам'}
              </button>
              {frame !== null && (
                <label>
                  Событие {frame} / {room.frames}
                  <input
                    type="range"
                    min="0"
                    max={room.frames}
                    value={frame}
                    onChange={(e) => setFrame(+e.target.value)}
                  />
                </label>
              )}
            </section>
          )}
        </>
      )}
      {!room?.game && (
        <footer>
          {resources.map((r) => (
            <ResourceControl
              className="legend-resource"
              key={r}
              kind={r}
              focus={resourceFocus}
              label={names[r]}
            >
              <ResourceBadge kind={r} />
              {names[r]}
            </ResourceControl>
          ))}
        </footer>
      )}
      {rules && <Rules close={() => setRules(false)} />}
    </main>
  );
}
let cached: ReturnType<typeof generateBoard> | null = null,
  cacheKey = '';
function generateLobbyBoard(s: Settings) {
  const key = s.seed + ':' + s.seats + ':' + s.mode + ':' + s.layout;
  if (!cached || cacheKey !== key) {
    cached =
      s.mode === 'sea'
        ? generateSeaBoard(s.seed, s.seats, s.layout)
        : generateBoard(s.seed, s.seats, s.layout);
    cacheKey = key;
  }
  return cached;
}
