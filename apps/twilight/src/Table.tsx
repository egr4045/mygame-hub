import { useEffect, useState } from 'react';
import { faction, reasons, type Card, type Choice, type RoomView, type View } from './types';
import { cardName, cardText } from './cardsRu';
import { places, placeName, regions } from './atlas';
import { Rules } from './Rules';
import { PrintedMap } from './PrintedMap';

function CardDetail({ card }: { card: Card }) {
  return (
    <div className="cardDetail">
      <small>
        {faction[card.side]} · {card.scoring ? 'Подсчёт' : card.ops + ' ОП'}
      </small>
      <h3>{cardName(card)}</h3>
      <p>{cardText(card)}</p>
      {card.scoring && <p>Разыграйте до конца хода.</p>}
      {card.star && <small>После события карта выходит из игры.</small>}
      {card.id <= 110 && (
        <details>
          <summary>Архивная карта на английском</summary>
          <img
            className="printedCard"
            loading="lazy"
            src={import.meta.env.BASE_URL + 'deluxe/' + card.id + '.webp'}
            alt={card.name}
          />
        </details>
      )}
    </div>
  );
}
function Countries({
  guide,
  game,
  busy,
  move,
}: {
  game: View;
  guide?: Choice | null;
  busy: boolean;
  move: (key: string) => void;
}) {
  const [region, setRegion] = useState(game.board[0]!.region);
  const [boardStyle, setBoardStyle] = useState<'region' | 'world' | 'archive'>(
    guide || game.board[0]?.region === 'Berlin' ? 'region' : 'world',
  );
  const [selected, select] = useState('');
  const guidedRegion = game.board.find((c) => c.name === guide?.country)?.region;
  useEffect(() => {
    if (guidedRegion) setRegion(guidedRegion);
  }, [guidedRegion]);
  const area = game.board.filter((c) => c.region === region);
  const country = game.board.find((c) => c.name === selected);
  const matches = game.actions.filter((a) => a.country === selected);
  return (
    <section className="mapPanel">
      <div className="eyeline">
        <h2>Карта влияния</h2>
        <span className="legend">
          <i className="usDot" /> США <i className="ussrDot" /> СССР
        </span>
      </div>
      {region !== 'Berlin' && (
        <div className="boardSwitch">
          <button aria-pressed={boardStyle === 'world'} onClick={() => setBoardStyle('world')}>
            Карта мира
          </button>
          <button aria-pressed={boardStyle === 'region'} onClick={() => setBoardStyle('region')}>
            Схема региона
          </button>
          <button aria-pressed={boardStyle === 'archive'} onClick={() => setBoardStyle('archive')}>
            Архивное поле (англ.)
          </button>
        </div>
      )}
      {region !== 'Berlin' && (
        <nav className="regionNav" aria-label="Регионы">
          {Object.entries(regions)
            .filter(([id]) => id !== 'Berlin')
            .map(([id, name]) => (
              <button
                key={id}
                aria-pressed={id === region}
                onClick={() => {
                  setRegion(id);
                  select('');
                }}
              >
                {name}
                {game.actions.some(
                  (a) =>
                    a.country && game.board.some((c) => c.name === a.country && c.region === id),
                )
                  ? ' •'
                  : ''}
              </button>
            ))}
        </nav>
      )}
      {boardStyle !== 'region' ? (
        <PrintedMap
          guideCountry={guide?.country ?? null}
          archive={boardStyle === 'archive'}
          game={game}
          region={region}
          selected={selected}
          select={select}
        />
      ) : (
        <div className="mapScroll">
          <div className={'map ' + (region === 'Berlin' ? 'berlinMap' : '')}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {area.flatMap((c) =>
                c.neighbors
                  .filter((n) => n > c.name && area.some((t) => t.name === n))
                  .map((n) => {
                    const a = places.get(c.name)!,
                      b = places.get(n)!;
                    return (
                      <line
                        key={c.name + n}
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        className={selected === c.name || selected === n ? 'focusLine' : ''}
                      />
                    );
                  }),
              )}
            </svg>
            {area.map((c) => {
              const p = places.get(c.name)!;
              const owner =
                c.us - c.ussr >= c.stability ? 'us' : c.ussr - c.us >= c.stability ? 'ussr' : '';
              return (
                <button
                  key={c.name}
                  data-guided={guide?.country === c.name || undefined}
                  className={[
                    'node',
                    owner,
                    game.actions.some((a) => a.country === c.name) ? 'legal' : '',
                    selected === c.name ? 'selected' : '',
                  ].join(' ')}
                  style={{ left: p.x + '%', top: p.y + '%' }}
                  onClick={() => select(c.name)}
                  aria-pressed={selected === c.name}
                  aria-label={p.name}
                >
                  <strong>
                    {c.keyState && '★ '}
                    {p.name}
                  </strong>
                  <span>
                    <b>{c.us}</b> / <em>{c.ussr}</em>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="inspector">
        {country ? (
          <>
            <div>
              <strong>{placeName(country.name)}</strong> · стабильность {country.stability}{' '}
              {country.keyState && ' · ★'}
              <small>Связи: {country.neighbors.map(placeName).join(', ')}</small>
            </div>
            {matches.map((a) => (
              <button
                data-guided={guide?.key === a.key || undefined}
                className="action"
                disabled={busy}
                key={a.key}
                onClick={() => move(a.key)}
              >
                {a.label}
              </button>
            ))}
          </>
        ) : (
          <span>
            {game.actions.some((a) => a.country)
              ? 'Выберите выделенный пункт на карте.'
              : 'Выберите пункт, чтобы увидеть его стабильность и связи.'}
          </span>
        )}
      </div>
    </section>
  );
}
export function Table({
  room,
  guide,
  busy,
  move,
}: {
  room: RoomView;
  guide?: Choice | null;
  busy: boolean;
  move: (key: string) => void;
}) {
  const game = room.game!;
  const [picked, setPicked] = useState<number | null>(null);
  const card = game.hand.find((c) => c.id === picked);
  const standing = game.vp === 0 ? 'Равновесие' : faction[game.vp > 0 ? 'Us' : 'Ussr'];
  const quick = room.mode === 'berlin';
  return (
    <div className="table">
      <header className="tableTitle">
        <div>
          <small>{quick ? 'Берлин · 1948–1949' : 'Классическая кампания · 1945–1989'}</small>
          <h1>{quick ? 'Берлинский кризис' : 'Сумеречная борьба'}</h1>
        </div>
        <b className={'sideTag ' + room.me}>{faction[room.me]} · вы</b>
      </header>
      <div className="tracks">
        <div>
          <small>{quick ? 'Раунд' : 'Ход'}</small>
          <b>
            {game.turn} / {quick ? 6 : 10}
          </b>
        </div>
        <div>
          <small>{quick ? 'Престиж' : 'Победные очки'}</small>
          <b>
            {Math.abs(game.vp)} · {standing}
          </b>
        </div>
        {game.tracks.map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <b>{v}</b>
          </div>
        ))}
      </div>
      {game.winner && (
        <div className="result" role="status">
          <h2>{game.winner.side ? 'Победа ' + faction[game.winner.side] : 'Ничья'}</h2>
          <p>{reasons[game.winner.reason] ?? 'Партия завершена'}</p>
        </div>
      )}
      <div className="tableCols">
        <Countries guide={guide ?? null} game={game} busy={busy} move={move} />
        <aside className="decision">
          <small>
            {game.phase}
            {game.round ? ' · ' + game.round : ''}
          </small>
          <h2>
            {game.winner
              ? 'Партия завершена'
              : room.me === game.decider
                ? 'Ваш ход'
                : 'Ход ' + faction[game.decider]}
          </h2>
          {game.inPlay && <CardDetail card={game.inPlay} />}
          {!game.winner && room.me === game.decider && !game.inPlay && (
            <p>
              {game.phase === 'Стартовая расстановка'
                ? 'Распределите влияние в выделенных странах Европы.'
                : game.actions.some((a) => a.card)
                  ? 'Выберите карту в руке и подтвердите розыгрыш.'
                  : 'Выберите доступное действие.'}
            </p>
          )}
          {quick &&
            game.inPlay &&
            game.inPlay.side !== room.me &&
            game.inPlay.side !== 'Neutral' &&
            game.actions.some((a) => a.key === 'ops') && (
              <p>При выборе операций или давления сначала произойдёт событие соперника.</p>
            )}
          {game.notes.map((note, i) => (
            <p key={i}>{note}</p>
          ))}
          <div className="actions">
            {game.actions
              .filter((a) => !a.card && !a.country)
              .map((a) => (
                <button
                  data-guided={guide?.key === a.key || undefined}
                  key={a.key}
                  disabled={busy}
                  onClick={() => move(a.key)}
                >
                  {a.label}
                </button>
              ))}
          </div>
        </aside>
      </div>
      <section className="handPanel">
        <div className="eyeline">
          <h2>Ваши карты</h2>
          <span>В руке соперника · {game.opponentCount}</span>
        </div>
        <div className="hand">
          {game.hand.map((c) => (
            <button
              data-guided={guide?.card === c.id || undefined}
              className={'playingCard ' + c.side}
              aria-pressed={picked === c.id}
              key={c.id}
              onClick={() => setPicked(c.id)}
            >
              {!quick && (
                <small className="cardEra">
                  {c.id === 6
                    ? 'Особая карта'
                    : c.scoring
                      ? 'Подсчёт региона'
                      : 'Историческое событие'}{' '}
                  · № {c.id}
                </small>
              )}
              <span>
                <b>{c.scoring ? '★' : c.ops}</b>
                <small>{faction[c.side]}</small>
              </span>
              <strong>{cardName(c)}</strong>
            </button>
          ))}
        </div>
        {card && (
          <div className="picked">
            <CardDetail card={card} />
            {game.actions
              .filter((a) => a.card === card.id)
              .map((a) => (
                <button
                  data-guided={guide?.key === a.key || undefined}
                  disabled={busy}
                  className="primary"
                  key={a.key}
                  onClick={() => move(a.key)}
                >
                  {a.label}
                </button>
              ))}
          </div>
        )}
      </section>
      <details className="rules">
        <summary>Журнал партии · {game.log.length}</summary>
        <ol reversed>
          {game.log
            .slice()
            .reverse()
            .map((line, i) => (
              <li key={game.log.length - i}>{line}</li>
            ))}
        </ol>
      </details>
      <details className="rules">
        <summary>Сброс и выбывшие карты</summary>
        <p>
          <b>Сброс.</b> {game.discard.map(cardName).join(', ') || 'Пусто'}
        </p>
        <p>
          <b>Вышли из игры.</b> {game.removed.map(cardName).join(', ') || 'Пусто'}
        </p>
      </details>
      <Rules mode={room.mode} showReference={guide === undefined} />
    </div>
  );
}
