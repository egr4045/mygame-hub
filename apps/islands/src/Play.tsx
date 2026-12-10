import { useEffect, useState } from 'react';
import { RollDisplay } from './RollDisplay';
import { ResourceFlights } from './ResourceFlights';
import { tableNow } from './tableClock';
import { Board, Swatch, type Tool } from './IslandMap';
import {
  resourceLabel,
  ResourceCards,
  Cost,
  cardCount,
  useResourceFocus,
  ResourceControl,
  type ResourceFocus,
} from './ResourceCards';
import { Icon, ResourceIcon, ResourceBadge, RobberIcon, resourceStyle } from './Symbols';
import { hand, names, resources, total, type Hand, type Resource } from './board';
import { cardNames, costs, type Build, type Card, type GameView, type Phase } from './game';
import type { Command } from './commands';
const phases: Record<Phase, string> = {
  setupSettlement: 'Поставьте поселение',
  setupRoad: 'Проложите дорогу',
  roll: 'Бросьте кубики',
  action: 'Торгуйте и стройте',
  discard: 'Сброс ресурсов',
  robber: 'Переместите разбойника',
  steal: 'Выберите соперника',
  freeRoad: 'Постройте бесплатную дорогу',
  special: 'Специальное строительство',
  gold: 'Выбор ресурса за золото',
  won: 'Партия завершена',
};
const labels = {
  ship: 'Корабль',
  road: 'Дорога',
  settlement: 'Поселение',
  city: 'Город',
  buy: 'Развитие',
};

function Picker({
  values,
  limits,
  onChange,
}: {
  values: Hand;
  limits: Hand;
  onChange: (h: Hand) => void;
}) {
  const setAmount = (r: Resource, n: number) =>
    onChange({
      ...values,
      [r]: Math.max(0, Math.min(limits[r], Number.isFinite(n) ? Math.trunc(n) : 0)),
    });
  return (
    <div className="picker">
      {resources.map((r) => (
        <div key={r} className="pick-card" style={resourceStyle(r)}>
          <button
            type="button"
            className="pick-add"
            disabled={values[r] >= limits[r]}
            aria-label={'Добавить · ' + names[r]}
            onClick={() => setAmount(r, values[r] + 1)}
          >
            <ResourceIcon kind={r} />
            <i aria-hidden="true">+</i>
            <span>{names[r]}</span>
          </button>
          <div className="pick-amount">
            <button
              type="button"
              disabled={!values[r]}
              aria-label={'Убрать · ' + names[r]}
              onClick={() => setAmount(r, values[r] - 1)}
            >
              −
            </button>
            <input
              type="number"
              aria-label={names[r]}
              min={0}
              max={limits[r]}
              value={values[r]}
              onChange={(e) => setAmount(r, +e.target.value)}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
function ResourceSelect({ value, set }: { value: Resource; set: (r: Resource) => void }) {
  return (
    <label className="resource-select">
      <ResourceBadge kind={value} />
      <select aria-label="Ресурс" value={value} onChange={(e) => set(e.target.value as Resource)}>
        {resources.map((r) => (
          <option key={r} value={r}>
            {names[r]}
          </option>
        ))}
      </select>
    </label>
  );
}
function Bank({ cards, focus }: { cards: Hand; focus: ResourceFocus }) {
  return (
    <div className="bank">
      {resources.map((r) => (
        <ResourceControl
          className="bank-pile"
          key={r}
          kind={r}
          focus={focus}
          label={names[r] + ' · ' + cards[r]}
        >
          <ResourceBadge kind={r} />
          <b>{cards[r]}</b>
        </ResourceControl>
      ))}
    </div>
  );
}
function TurnClock({ deadline }: { deadline: number }) {
  const [now, setNow] = useState(tableNow);
  useEffect(() => {
    const timer = setInterval(() => setNow(tableNow()), 500);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  return (
    <span
      className={'turn-clock' + (seconds <= 10 ? ' closing' : '')}
      aria-label={'Осталось ' + seconds + ' с'}
    >
      <Icon name="clock" />
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </span>
  );
}
function Trade({ g, move }: { g: GameView; move: (c: Command) => void }) {
  const [tab, setTab] = useState<'bank' | 'people'>('people'),
    [give, setGive] = useState(hand()),
    [want, setWant] = useState(hand()),
    [from, setFrom] = useState<Resource>('wood'),
    [to, setTo] = useState<Resource>('ore');
  return (
    <>
      <div className="tabs">
        <button className={tab === 'people' ? 'chosen' : ''} onClick={() => setTab('people')}>
          С игроками
        </button>
        <button className={tab === 'bank' ? 'chosen' : ''} onClick={() => setTab('bank')}>
          С банком
        </button>
      </div>
      {tab === 'bank' ? (
        <>
          <p>Отдаёте · курс {g.rates[from]}:1</p>
          <ResourceSelect value={from} set={setFrom} />
          <p>Получаете</p>
          <ResourceSelect value={to} set={setTo} />
          <button
            className="primary"
            disabled={
              g.turn !== g.me || g.cards[from] < g.rates[from] || from === to || !g.bank[to]
            }
            onClick={() => move({ type: 'bank', give: from, get: to })}
          >
            Обменять {g.rates[from]} на 1
          </button>
        </>
      ) : (
        <>
          <details>
            <summary>Торговое эмбарго</summary>
            {g.players.map(
              (p, i) =>
                i !== g.me && (
                  <label className="embargo" key={i}>
                    <input
                      type="checkbox"
                      checked={g.blocked.includes(i)}
                      onChange={() => move({ type: 'embargo', player: i })}
                    />
                    {p.name}
                  </label>
                ),
            )}
          </details>
          <p>Для открытого предложения оставьте одну сторону пустой.</p>
          <p>Отдаёте</p>
          <Picker values={give} limits={g.cards} onChange={setGive} />
          <p>Хотите получить</p>
          <Picker values={want} limits={hand(29)} onChange={setWant} />
          <button
            className="primary"
            disabled={
              (!total(give) && !total(want)) ||
              !total(g.cards) ||
              resources.some((r) => give[r] && want[r])
            }
            onClick={() => move({ type: 'offer', give, want })}
          >
            {g.turn === g.me ? 'Предложить обмен' : 'Встречное предложение'}
          </button>
        </>
      )}
    </>
  );
}
function Offers({ g, move }: { g: GameView; move: (c: Command) => void }) {
  return (
    <>
      {g.offers.map((o) => (
        <div className="offer" key={o.id}>
          <b>{g.players[o.by].name}</b>
          <p>
            {total(o.give) ? <Cost cost={o.give} /> : 'Любой ресурс'} →{' '}
            {total(o.want) ? <Cost cost={o.want} /> : 'Любой ресурс'}
          </p>
          {g.me === o.by ? (
            <>
              {Object.entries(o.answers).map(([id, yes]) =>
                yes ? (
                  <button key={id} onClick={() => move({ type: 'deal', offer: o.id, with: +id })}>
                    Обмен с {g.players[+id].name}
                  </button>
                ) : (
                  <small key={id}>{g.players[+id].name} · отказ </small>
                ),
              )}
              <button onClick={() => move({ type: 'withdraw', offer: o.id })}>Отозвать</button>
            </>
          ) : g.me >= 0 && (g.rush || o.by === g.turn || g.me === g.turn) ? (
            <>
              <button
                disabled={
                  !total(o.want) ||
                  !total(o.give) ||
                  g.tradingBlocked[o.by] ||
                  o.answers[g.me] === true ||
                  resources.some((r) => g.cards[r] < o.want[r])
                }
                onClick={() => move({ type: 'respond', offer: o.id, accept: true })}
              >
                Согласиться
              </button>{' '}
              <button
                disabled={o.answers[g.me] === false}
                onClick={() => move({ type: 'respond', offer: o.id, accept: false })}
              >
                Отказать
              </button>
            </>
          ) : null}
        </div>
      ))}
    </>
  );
}
function RollHistory({ rolls }: { rolls: number[] }) {
  const counts = Array.from({ length: 11 }, (_, i) => rolls[i + 2] ?? 0),
    highest = Math.max(1, ...counts);
  return (
    <details className="roll-history">
      <summary>Статистика бросков · {counts.reduce((sum, n) => sum + n, 0)}</summary>
      <div className="roll-bars">
        {counts.map((n, i) => (
          <div key={i} title={i + 2 + ' · ' + n}>
            <small>{n || '·'}</small>
            <i style={{ height: Math.max(1, Math.round((n / highest) * 34)) }} />
            <b>{i + 2}</b>
          </div>
        ))}
      </div>
    </details>
  );
}
export function Play({
  g,
  move,
  locked,
  replayMode = false,
}: {
  g: GameView;
  move: (c: Command) => void;
  locked: boolean;
  replayMode?: boolean;
}) {
  const resourceFocus = useResourceFocus();
  const [buildChoice, setBuildChoice] = useState<{ kinds: Build[]; at: number } | null>(null);
  const [showBuild, setShowBuild] = useState(false);
  const [shipFrom, setShipFrom] = useState<number | null>(null);
  const [tool, setTool] = useState<Tool>(null),
    [dialog, setDialog] = useState<'trade' | 'cards' | null>(null),
    [drop, setDrop] = useState(hand()),
    [r1, setR1] = useState<Resource>('ore'),
    [r2, setR2] = useState<Resource>('grain');
  useEffect(() => {
    setTool(null);
    setShipFrom(null);
    setDialog(null);
    setBuildChoice(null);
    setShowBuild(false);
    setDrop(hand());
  }, [g.phase, g.active, g.round]);
  const mine = g.active === g.me,
    finished = g.phase === 'won',
    active = g.players[g.active],
    canAct = mine && !locked && !replayMode;
  const forced: Tool = mine
    ? ((
        {
          setupSettlement: 'settlement',
          setupRoad: 'road',
          freeRoad: 'road',
          robber: 'robber',
        } as Partial<Record<Phase, Tool>>
      )[g.phase] ?? null)
    : null;
  const choice = canAct
    ? forced === 'road' && g.legal.ship.length > 0 && (tool === 'ship' || !g.legal.road.length)
      ? 'ship'
      : (forced ?? tool)
    : null;
  const canBrowseBuilds = ['roll', 'action', 'special'].includes(g.phase);
  const chooseFreeRoute = forced === 'road' && !!g.legal.ship.length && !!g.legal.road.length;
  const hasDevCards = g.dev.length + g.fresh.length > 0;
  const hasCommands =
    canBrowseBuilds || chooseFreeRoute || hasDevCards || (mine && g.phase === 'freeRoad');
  const select = (at: number) => {
    if (!choice) return;
    if (choice === 'moveShip') {
      if (shipFrom === null) {
        setShipFrom(at);
        return;
      }
      move({ type: 'relocate', from: shipFrom, to: at });
      setShipFrom(null);
      setTool(null);
      return;
    }
    move(choice === 'robber' ? { type: 'robber', at } : { type: 'build', kind: choice, at });
    setTool(null);
  };
  const subtitle = finished
    ? g.players[g.winner].name + ' побеждает'
    : g.phase === 'discard'
      ? g.owed
        ? 'Выберите ' + g.owed + ' карт'
        : 'Ждём сброса остальных'
      : mine
        ? phases[g.phase]
        : 'Ходит ' + active.name;
  const playCard = (c: Card) => {
    if (c === 'point') return;
    move({
      type: 'play',
      card: c,
      pick: c === 'plenty' ? (total(g.bank) > 1 ? [r1, r2] : [r1]) : c === 'monopoly' ? [r1] : [],
    });
    setDialog(null);
  };
  return (
    <>
      <div className="play-grid island-table">
        {!replayMode && (
          <ResourceFlights
            events={g.resourceEvents}
            lastRoll={g.lastRoll}
            me={g.me}
            players={g.players}
          />
        )}
        <section className="sea game-sea">
          <div className="board-heading">
            <div className="sea-heading">
              <div className="turn-meta">
                <span className={'turn-light' + (mine && !finished ? ' mine' : '')} />
                {finished
                  ? 'Итоги партии'
                  : g.rush
                    ? 'Rush · бросок ' + g.round
                    : g.phase.startsWith('setup')
                      ? 'Стартовая расстановка'
                      : 'Ход ' + g.round}
                {mine && !finished && (
                  <span className="my-turn">{g.rush ? 'Одновременный ход' : 'Ваш ход'}</span>
                )}
              </div>
              <strong aria-live="polite">{subtitle}</strong>
              {g.rush && (
                <small>
                  Разбойник ·{' '}
                  {g.players[g.rush.moving >= 0 ? g.rush.moving : g.rush.nextRobber].name}
                </small>
              )}
            </div>
            <div className="roll-state">
              <RollDisplay dice={g.dice} event={replayMode ? null : g.lastRoll} />
              {!finished && !replayMode && (g.settings.seconds > 0 || g.rush) && (
                <TurnClock deadline={g.rush?.nextRoll ?? g.deadline} />
              )}
            </div>
          </div>
          <Board
            board={g.board}
            focusResource={resourceFocus.active}
            g={g}
            tool={choice}
            onBuild={
              canAct && !choice && ['special', 'action'].includes(g.phase)
                ? (kinds, at) => {
                    if (kinds.length === 1) move({ type: 'build', kind: kinds[0], at });
                    else setBuildChoice({ kinds, at });
                  }
                : undefined
            }
            highlight={
              choice === 'moveShip' && g.sea
                ? shipFrom === null
                  ? Object.keys(g.sea.moves).map(Number)
                  : (g.sea.moves[shipFrom] ?? [])
                : undefined
            }
            onPick={select}
          />
          {(choice || !g.phase.startsWith('setup')) && (
            <div className="prompt-wrap">
              <div className="map-prompt" role="status">
                {!choice ? (
                  <span className="info-dot" aria-hidden="true">
                    i
                  </span>
                ) : choice === 'robber' ? (
                  <RobberIcon width={16} height={19} />
                ) : choice === 'ship' || choice === 'moveShip' ? (
                  <Icon name="ship" className="prompt-ship" />
                ) : (
                  <span className={'sample sample-' + choice} aria-hidden="true" />
                )}
                {!choice
                  ? 'Нажмите на гекс, чтобы изучить его'
                  : choice === 'robber'
                    ? g.sea
                      ? 'Выберите гекс для разбойника или пирата'
                      : 'Выберите гекс для разбойника'
                    : choice === 'moveShip'
                      ? shipFrom === null
                        ? 'Выберите корабль для переноса'
                        : 'Выберите новый участок пути'
                      : choice === 'road' || choice === 'ship'
                        ? 'Выберите отмеченное ребро'
                        : 'Выберите отмеченную вершину'}
              </div>
            </div>
          )}
        </section>
        <aside className="side game-side">
          <div className="roster">
            <div className="section-title">
              <h2>За столом</h2>
              <span className="target-score" title="Очков для победы">
                <Icon name="trophy" /> до {g.settings.target}
              </span>
            </div>
            <div className="seat-strip">
              {g.players.map((p, i) => (
                <div
                  className={'player ' + (i === g.active && !finished ? 'active' : '')}
                  key={i}
                  data-seat={i}
                >
                  <Swatch color={p.color} />
                  <span className="player-name">
                    <b>
                      {p.name}
                      {i === g.me && <em>вы</em>}
                    </b>
                    <small>
                      {p.bot ? 'Бот · ' : ''}
                      {cardCount(p.count)}
                      {p.devCount > 0 && ' · ' + p.devCount + ' развития'}
                    </small>
                  </span>
                  <strong title={'Дорога ' + p.road + ' · рыцари ' + p.knights}>
                    {g.longest === i ? '━ ' : ''}
                    {g.army === i ? '♞ ' : ''}
                    {p.points} <Icon name="trophy" />
                  </strong>
                </div>
              ))}
            </div>
          </div>
          {g.me >= 0 && !replayMode && !finished && hasCommands && (
            <fieldset disabled={locked} className="actions">
              {showBuild && (
                <div className="build-tools" id="build-catalog" aria-label="Стоимость построек">
                  {(Object.keys(labels) as (keyof typeof labels)[])
                    .filter((k) => k !== 'ship' || g.sea)
                    .map((k) => (
                      <button
                        key={k}
                        className={choice === k ? 'selected' : ''}
                        aria-pressed={k === 'buy' ? undefined : choice === k}
                        aria-label={labels[k] + ' · ' + (k === 'buy' ? g.deck : g.stock[k])}
                        aria-description={'Стоимость: ' + resourceLabel(costs[k])}
                        title={labels[k] + ' · ' + resourceLabel(costs[k])}
                        disabled={!mine || (k === 'buy' ? !g.canBuy : !g.legal[k].length)}
                        onClick={() => {
                          if (k === 'buy') move({ type: 'buy' });
                          else setTool(tool === k ? null : k);
                          setShowBuild(false);
                        }}
                      >
                        <span className="build-label">
                          <Icon name={k} />
                          {labels[k]}
                        </span>
                        <span className="build-detail">
                          <Cost cost={costs[k]} />
                          <small title="Осталось">{k === 'buy' ? g.deck : g.stock[k]}</small>
                        </span>
                      </button>
                    ))}
                </div>
              )}
              {chooseFreeRoute && (
                <div className="route-switch" aria-label="Бесплатный путь">
                  {(['road', 'ship'] as const).map((k) => (
                    <button key={k} aria-pressed={choice === k} onClick={() => setTool(k)}>
                      <Icon name={k} />
                      {labels[k]}
                    </button>
                  ))}
                </div>
              )}
              {g.sea && Object.keys(g.sea.moves).length > 0 && (
                <button
                  onClick={() => {
                    setTool(tool === 'moveShip' ? null : 'moveShip');
                    setShipFrom(null);
                  }}
                >
                  Переставить корабль
                </button>
              )}
              <div className="turn-buttons">
                {canBrowseBuilds && (
                  <button
                    aria-expanded={showBuild}
                    aria-controls={showBuild ? 'build-catalog' : undefined}
                    onClick={() => setShowBuild(!showBuild)}
                  >
                    <Icon name="settlement" />
                    Постройки
                  </button>
                )}
                {choice && !forced && (
                  <button
                    onClick={() => {
                      setTool(null);
                      setShipFrom(null);
                    }}
                  >
                    Отменить выбор
                  </button>
                )}
                {g.phase === 'action' && (
                  <button onClick={() => setDialog('trade')}>
                    <Icon name="trade" />
                    Торговать
                  </button>
                )}
                {hasDevCards && (
                  <button onClick={() => setDialog('cards')}>
                    <Icon name="buy" />
                    Карты ({g.dev.length + g.fresh.length})
                  </button>
                )}
                {g.rush && g.phase === 'action' && g.me >= 0 ? (
                  <button
                    className="primary"
                    disabled={g.rush.voted || g.rush.moving >= 0}
                    onClick={() => move({ type: 'vote' })}
                  >
                    {g.rush.voted ? 'Голос учтён' : 'Ускорить бросок'}
                  </button>
                ) : g.phase === 'roll' && mine ? (
                  <button className="primary" onClick={() => move({ type: 'roll' })}>
                    Бросить кубики
                  </button>
                ) : mine && (g.phase === 'action' || g.phase === 'special') ? (
                  <button className="primary" onClick={() => move({ type: 'end' })}>
                    Завершить ход
                  </button>
                ) : g.phase === 'freeRoad' && mine ? (
                  <button onClick={() => move({ type: 'skipRoads' })}>Пропустить дорогу</button>
                ) : !g.rush &&
                  g.players.length > 4 &&
                  !mine &&
                  ['roll', 'action'].includes(g.phase) ? (
                  <button disabled={g.requested} onClick={() => move({ type: 'requestBuild' })}>
                    {g.requested ? 'В очереди' : 'Запросить стройку'}
                  </button>
                ) : null}
              </div>
            </fieldset>
          )}
          <div className="table-ledger">
            <details>
              <summary data-bank-anchor>
                Банк <span>{g.deck} карт развития</span>
              </summary>
              <Bank cards={g.bank} focus={resourceFocus} />
            </details>
            <RollHistory rolls={g.rolls} />
            <details>
              <summary>Хроника партии</summary>
              <ol className="chronicle">
                {[...g.log].reverse().map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ol>
            </details>
          </div>
        </aside>
        {g.me < 0 ? (
          <section className="spectator-key">
            <h3>Наблюдение</h3>
            {resources.map((r) => (
              <ResourceControl
                key={r}
                className="legend-resource"
                kind={r}
                focus={resourceFocus}
                label={names[r]}
              >
                <ResourceBadge kind={r} />
                {names[r]}
              </ResourceControl>
            ))}
          </section>
        ) : (
          <section className="hand-bar">
            <div className="hand-group">
              <div className="section-title">
                <h3>Ваша рука</h3>
                {resourceFocus.pinned && (
                  <button
                    className="clear-focus"
                    onClick={resourceFocus.clear}
                    aria-label="Снять подсветку ресурса"
                  >
                    {names[resourceFocus.pinned]} ×
                  </button>
                )}
                <span>{cardCount(total(g.cards))}</span>
              </div>
              <ResourceCards cards={g.cards} focus={resourceFocus} />
            </div>
          </section>
        )}
      </div>
      {!!g.offers.length && !replayMode && (
        <section className="offers">
          <Offers g={g} move={move} />
        </section>
      )}
      {buildChoice && !replayMode && (
        <div className="veil">
          <section className="modal" role="dialog" aria-modal="true">
            <div className="section-title">
              <h2>Дорога или корабль?</h2>
              <button aria-label="Закрыть" onClick={() => setBuildChoice(null)}>
                ×
              </button>
            </div>
            {buildChoice.kinds.map((kind) => (
              <button
                key={kind}
                className="card-action"
                disabled={locked || !g.legal[kind].includes(buildChoice.at)}
                onClick={() => {
                  move({ type: 'build', kind, at: buildChoice.at });
                  setBuildChoice(null);
                }}
              >
                <Icon name={kind} />
                {labels[kind]} <Cost cost={costs[kind]} />
              </button>
            ))}
          </section>
        </div>
      )}
      {!!g.sea?.gold && g.phase === 'gold' && !replayMode && (
        <div className="veil">
          <section className="modal">
            <h2>Золотая жила</h2>
            <p>Выберите ресурс · осталось {g.sea.gold}</p>
            {resources.map((r) => (
              <button
                key={r}
                disabled={!g.bank[r] || locked}
                onClick={() => move({ type: 'gold', resource: r })}
              >
                <ResourceBadge kind={r} />
                {names[r]}
              </button>
            ))}
          </section>
        </div>
      )}
      {((dialog && g.me >= 0) ||
        (g.phase === 'discard' && g.owed > 0) ||
        (g.phase === 'steal' && mine)) &&
        !replayMode && (
          <div className="veil">
            <section className="modal" role="dialog" aria-modal="true">
              <div className="section-title">
                <h2>
                  {dialog === 'trade'
                    ? 'Торговля'
                    : dialog === 'cards'
                      ? 'Карты развития'
                      : g.phase === 'discard'
                        ? 'Сбросьте ' + g.owed + ' карт'
                        : 'У кого взять карту?'}
                </h2>
                {dialog && (
                  <button aria-label="Закрыть" onClick={() => setDialog(null)}>
                    ×
                  </button>
                )}
              </div>
              <fieldset disabled={locked}>
                {dialog === 'trade' ? (
                  <Trade
                    g={g}
                    move={(c) => {
                      move(c);
                      setDialog(null);
                    }}
                  />
                ) : dialog === 'cards' ? (
                  <>
                    {g.dev.includes('plenty') && <p>Для изобилия выберите два ресурса.</p>}
                    {g.dev.includes('monopoly') && <p>Для монополии выберите первый ресурс.</p>}
                    {(g.dev.includes('monopoly') || g.dev.includes('plenty')) && (
                      <ResourceSelect value={r1} set={setR1} />
                    )}
                    {g.dev.includes('plenty') && <ResourceSelect value={r2} set={setR2} />}
                    {[...new Set(g.dev)].map((c) => (
                      <button
                        className="card-action"
                        key={c}
                        disabled={
                          c === 'point' || g.used || !mine || !['action', 'roll'].includes(g.phase)
                        }
                        onClick={() => playCard(c)}
                      >
                        {cardNames[c]} × {g.dev.filter((v) => v === c).length}
                      </button>
                    ))}
                    {!!g.fresh.length && (
                      <p>Куплены в этот ход · {g.fresh.map((c) => cardNames[c]).join(', ')}</p>
                    )}
                  </>
                ) : g.phase === 'discard' ? (
                  <>
                    <Picker values={drop} limits={g.cards} onChange={setDrop} />
                    <button
                      className="primary"
                      disabled={total(drop) !== g.owed}
                      onClick={() => move({ type: 'discard', cards: drop })}
                    >
                      Сбросить {total(drop)} из {g.owed}
                    </button>
                  </>
                ) : (
                  g.legal.victims.map((i) => (
                    <button key={i} onClick={() => move({ type: 'steal', player: i })}>
                      {g.players[i].name} · {g.players[i].count} карт
                    </button>
                  ))
                )}
              </fieldset>
            </section>
          </div>
        )}
    </>
  );
}
