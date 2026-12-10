import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { HexInfo } from './HexInfo';
import { names, pips, type Board as Island, type Tile, type Resource } from './board';
import { colors, type Build, type GameView } from './game';
import { Icon, ResourceIcon, RobberIcon, landColor } from './Symbols';
export type Tool = Build | 'robber' | 'moveShip' | null;
const scale = 52;
const labels = {
  road: 'Дорога',
  ship: 'Корабль',
  moveShip: 'Корабль',
  settlement: 'Поселение',
  city: 'Город',
};
function activate(e: KeyboardEvent<SVGElement>, act: () => void) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    act();
  }
}
function House({ color, city = false }: { color: string; city?: boolean }) {
  if (city)
    return (
      <g stroke="#2b4046" strokeWidth="1.55" strokeLinejoin="round">
        <path d="M-14 3V-5l5-7 6 3v-6l6-8 9 5V4L2 10Z" fill={color} />
        <path d="m-14-5 5-7 6 3-5 7Zm11-10 6-8 9 5-6 8Z" fill="#fff" opacity=".34" stroke="none" />
        <path d="m2 10 10-6v-17L5-9v9L2 2Z" fill="#253b42" opacity=".2" stroke="none" />
        <path d="M-8 5V0l3 1v5" fill="#30474c" stroke="none" />
      </g>
    );
  return (
    <g stroke="#2b4046" strokeWidth="1.65" strokeLinejoin="round">
      <path d="M-12 5V-2l6-10 10-4 8 11V4L1 10Z" fill={color} />
      <path d="m-6-12 10-4 8 11L1-1Z" fill="#fff" opacity=".34" stroke="none" />
      <path d="M1-1 12-5V4L1 10Z" fill="#263d44" opacity=".2" stroke="none" />
      <path d="m-12-2 6-10L1-1v11" fill="none" strokeWidth="1.25" />
      <path d="M-8 6V1l3 1v5" fill="#34474a" stroke="none" />
    </g>
  );
}
function Token({ number, hit, blocked }: { number: number; hit: boolean; blocked: boolean }) {
  const hot = pips(number) === 5;
  return (
    <g
      className={'number-token' + (hit ? ' produced' : '') + (blocked ? ' blocked' : '')}
      transform="translate(0 16)"
    >
      {hit && <circle r="18.2" fill="none" stroke="#28665b" strokeWidth="2.4" />}
      <circle cy="1" r="15" fill="#534d3935" />
      <circle
        r="15"
        fill={blocked ? '#e1e4dc' : '#fff9e9'}
        stroke={hit ? '#467c62' : '#756f5c'}
        strokeOpacity={hit ? 1 : 0.48}
        strokeWidth="1"
      />
      <text
        y="3"
        textAnchor="middle"
        fill={blocked ? '#626c67' : hot ? '#ab4036' : '#283a3c'}
        fontSize="18.7"
        fontWeight="760"
      >
        {number}
      </text>
      {Array.from({ length: pips(number) }, (_, i) => (
        <circle
          key={i}
          cx={(i - (pips(number) - 1) / 2) * 3.65}
          cy="8"
          r="1.35"
          fill={hot ? '#a34436' : '#455451'}
        />
      ))}
    </g>
  );
}
function Land({
  tile,
  points,
  robber,
  pirate,
  hit,
  selectable,
  inspect,
  focused,
  inspected,
  navigate,
  index,
  focusResource,
}: {
  tile: Tile;
  points: string;
  robber: boolean;
  pirate: boolean;
  hit: boolean;
  selectable: boolean;
  inspect: (anchor: SVGGElement) => void;
  focused: boolean;
  inspected: boolean;
  navigate: (event: KeyboardEvent<SVGGElement>) => void;
  index: number;
  focusResource: Resource | null;
}) {
  const kind = tile.terrain,
    sea = kind === 'sea';
  return (
    <g
      className={
        'hex' +
        (inspected ? ' inspected' : '') +
        (selectable ? ' place-tile' : '') +
        (focusResource ? (kind === focusResource ? ' matching' : sea ? '' : ' subdued') : '')
      }
      role="button"
      data-hex={index}
      aria-haspopup="dialog"
      aria-expanded={inspected}
      tabIndex={focused ? 0 : -1}
      aria-label={
        names[kind] +
        ' ' +
        (tile.number || '') +
        (robber ? ' · разбойник' : '') +
        ' · гекс ' +
        (index + 1)
      }
      onClick={(e) => inspect(e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key.startsWith('Arrow')) navigate(e);
        else activate(e, () => inspect(e.currentTarget));
      }}
    >
      <title>
        {names[kind]}
        {tile.number ? ' · ' + tile.number : ''}
        {robber ? ' · заблокировано разбойником' : ''}
      </title>
      <polygon
        className="tile-base"
        points={points}
        fill={sea ? '#bad9dd' : landColor[kind]}
        stroke={sea ? '#9abec3' : '#f6edd6'}
        strokeWidth={sea ? 1.1 : 2.4}
        strokeLinejoin="round"
      />
      <g transform={'translate(' + tile.x * scale + ' ' + tile.y * scale + ')'}>
        {focusResource === kind && (
          <path
            className="resource-outline"
            d="M0-47 41-23.5v47L0 47l-41-23.5v-47Z"
            fill="none"
            stroke="#315956"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
        )}
        {selectable && (
          <path
            className="tile-target"
            d="M0-45 39-22.5V22.5L0 45-39 22.5v-45Z"
            fill="none"
            stroke="#1b5b67"
            strokeWidth="2.1"
            strokeDasharray="5 4"
          />
        )}
        {kind !== 'desert' && !sea && (
          <ResourceIcon
            kind={kind}
            x={-20}
            y={-37}
            width={40}
            height={40}
            opacity={robber ? 0.64 : 1}
          />
        )}
        {kind === 'desert' && (
          <ResourceIcon kind="desert" x={-23} y={robber ? -5 : -19} width={46} height={36} />
        )}
        {tile.number > 0 && <Token number={tile.number} blocked={robber} hit={hit && !robber} />}
        {robber && (
          <g
            transform={
              kind === 'desert' ? 'translate(0 -3) scale(1.16)' : 'translate(21 -9) scale(.93)'
            }
          >
            <RobberIcon x={-18} y={-23} width={36} height={44} className="robber-piece" />
          </g>
        )}
        {pirate && (
          <g transform="translate(-14 -13)">
            <Icon name="ship" width={28} height={28} color="#33464f" />
          </g>
        )}
      </g>
    </g>
  );
}
function Site({
  tool,
  x,
  y,
  angle,
  index,
  direct = false,
  color,
  onPick,
}: {
  tool: Exclude<Tool, 'robber' | null>;
  x: number;
  y: number;
  angle: number;
  index: number;
  direct?: boolean;
  color: string;
  onPick: () => void;
}) {
  const edge = tool === 'road' || tool === 'ship' || tool === 'moveShip';
  return (
    <g
      className={
        (direct ? 'build-hit' : 'legal-site') + ' target ' + (edge ? 'edge-target' : 'node-target')
      }
      role="button"
      aria-label={labels[tool] + ' ' + (index + 1)}
      tabIndex={0}
      transform={'translate(' + x + ' ' + y + ')'}
      onClick={onPick}
      onKeyDown={(e) => activate(e, onPick)}
    >
      <title>
        {labels[tool]} · {edge ? 'ребро' : 'вершина'} {index + 1}
      </title>
      {edge ? (
        <g transform={'rotate(' + angle + ')'}>
          <rect x="-22" y="-13" width="44" height="26" rx="10" fill="transparent" />
          <g className="target-idle">
            <path d="M-15 0H15" stroke="#fcfff7" strokeWidth="7.5" strokeLinecap="round" />
            <path
              d="M-15 0H15"
              stroke="#20596b"
              strokeWidth="3.6"
              strokeDasharray="5 3"
              strokeLinecap="round"
            />
            {tool !== 'road' && (
              <g transform={'rotate(' + -angle + ')'}>
                <circle r="8" fill="#eff8f3" stroke="#27586a" strokeWidth="1.5" />
                <Icon name="ship" x={-6} y={-6} width={12} height={12} color="#27586a" />
              </g>
            )}
          </g>
          <g className="target-preview">
            {tool === 'road' ? (
              <>
                <path d="M-20 0H20" stroke="#23404b" strokeWidth="9" strokeLinecap="round" />
                <path d="M-20 0H20" stroke={color} strokeWidth="5.6" strokeLinecap="round" />
              </>
            ) : (
              <path
                d="M-16 0q12-12 30-3l3 3-5 4q-15 5-28-4Z"
                fill={color}
                stroke="#233f45"
                strokeWidth="2"
              />
            )}
          </g>
        </g>
      ) : (
        <>
          <circle r="17" fill="transparent" />
          <g className="target-idle" transform={tool === 'city' ? 'translate(9 -10)' : undefined}>
            <circle r={direct ? 5.5 : 6.3} fill="#fbfff9" stroke="#27586a" strokeWidth="2.1" />
            <path
              d={tool === 'city' ? 'M0 3v-6m-2.5 2.5L0-3l2.5 2.5' : 'M-2.6 0h5.2M0-2.6v5.2'}
              fill="none"
              stroke="#27586a"
              strokeWidth="1.55"
              strokeLinecap="round"
            />
          </g>
          <g className="target-preview">
            <House color={color} city={tool === 'city'} />
          </g>
        </>
      )}
    </g>
  );
}
export function Board({
  board,
  g,
  tool,
  onPick,
  highlight,
  openings = [],
  onBuild,
  focusResource = null,
  balanced = g?.settings.balanced ?? false,
}: {
  board: Island;
  g?: GameView | null;
  tool?: Tool;
  onPick?: (i: number) => void;
  highlight?: number[] | undefined;
  openings?: number[][];
  onBuild?: ((k: Build[], i: number) => void) | undefined;
  focusResource?: Resource | null;
  balanced?: boolean;
}) {
  const limit = Math.max(...board.vertices.map((v) => Math.abs(v.x))) * scale + 53,
    height = Math.max(...board.vertices.map((v) => Math.abs(v.y))) * scale + 35;
  const [zoom, setZoom] = useState(() =>
      g?.sea &&
      g.me >= 0 &&
      g.phase.startsWith('setup') &&
      window.matchMedia('(max-width: 600px)').matches
        ? 1.5
        : 1,
    ),
    [pan, setPan] = useState([0, 0]);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null),
    moved = useRef(false);
  const [focusTile, setFocusTile] = useState(0);
  const [inspected, setInspected] = useState<{ index: number; anchor: SVGGElement } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setInspected(null);
    setFocusTile(0);
  }, [board.seed]);
  useEffect(() => {
    if (!inspected) return;
    const outside = (e: PointerEvent) => {
      if (
        e.target instanceof Element &&
        !stage.current?.querySelector('.hex-info')?.contains(e.target) &&
        !inspected.anchor.contains(e.target)
      )
        setInspected(null);
    };
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInspected(null);
        inspected.anchor.focus({ preventScroll: true });
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [inspected]);
  const navigate = (i: number, event: KeyboardEvent<SVGGElement>) => {
    const directions: Record<string, number[]> = {
      ArrowRight: [1, 0],
      ArrowLeft: [-1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const dir = directions[event.key];
    if (!dir) return;
    event.preventDefault();
    const tile = board.tiles[i];
    const candidates = tile.neighbors
      .map((index) => {
        const { x, y } = board.tiles[index];
        return { index, score: (x - tile.x) * dir[0] + (y - tile.y) * dir[1] };
      })
      .sort((a, b) => b.score - a.score);
    if (!candidates.length || candidates[0].score < 0.1) return;
    const next = candidates[0].index;
    setFocusTile(next);
    setInspected(null);
    stage.current
      ?.querySelector<SVGGElement>('[data-hex="' + next + '"]')
      ?.focus({ preventScroll: true });
  };
  const changeZoom = (z: number) => {
    setInspected(null);
    const level = Math.max(1, Math.min(3, z)),
      bound = 1 - 1 / level;
    setZoom(level);
    setPan(([x, y]) => [
      Math.max(-limit * bound, Math.min(limit * bound, x)),
      Math.max(-height * bound, Math.min(height * bound, y)),
    ]);
  };
  const points = board.tiles.map((t) =>
    t.vertices
      .map((i) => {
        const v = board.vertices[i];
        return [v.x * scale, v.y * scale].join(',');
      })
      .join(' '),
  );
  const legal = highlight ?? (tool && tool !== 'moveShip' && g ? g.legal[tool] : []),
    robber = g?.robber ?? board.tiles.findIndex((t) => t.terrain === 'desert');
  const rolled = g?.dice.length === 2 ? g.dice[0] + g.dice[1] : 0;
  const color = g && g.me >= 0 ? colors[g.players[g.me].color] : '#34665e';
  const edgePosition = (i: number) => {
    const edge = board.edges[i],
      a = board.vertices[edge.a],
      b = board.vertices[edge.b];
    return {
      x: ((a.x + b.x) * scale) / 2,
      y: ((a.y + b.y) * scale) / 2,
      angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
    };
  };
  const vertexPosition = (i: number) => ({
    x: board.vertices[i].x * scale,
    y: board.vertices[i].y * scale,
    angle: 0,
  });
  const direct = new Map<string, { kinds: Build[]; at: number }>();
  if (g && !tool && onBuild)
    for (const kind of ['road', 'ship', 'city', 'settlement'] as const)
      for (const at of g.legal[kind]) {
        const key = (kind === 'road' || kind === 'ship' ? 'e' : 'v') + at;
        const prior = direct.get(key);
        if (prior) prior.kinds.push(kind);
        else direct.set(key, { kinds: [kind], at });
      }
  return (
    <div className="map-stage" ref={stage}>
      <svg
        className="island-board"
        viewBox={[
          pan[0] - limit / zoom,
          pan[1] - height / zoom,
          (2 * limit) / zoom,
          (2 * height) / zoom,
        ].join(' ')}
        aria-label="Игровое поле острова"
        aria-description="Перемещайтесь между гексами стрелками. Нажмите Enter, чтобы открыть подсказку."
        role="group"
        style={{ touchAction: zoom > 1 ? 'none' : 'pan-y' }}
        onPointerDown={(e) => {
          moved.current = false;
          if (zoom > 1) drag.current = { x: e.clientX, y: e.clientY, ox: pan[0], oy: pan[1] };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.x,
            dy = e.clientY - d.y;
          if (Math.abs(dx) + Math.abs(dy) < 5) return;
          moved.current = true;
          setInspected(null);
          e.currentTarget.setPointerCapture(e.pointerId);
          const rect = e.currentTarget.getBoundingClientRect(),
            unit = Math.max((limit * 2) / rect.width, (height * 2) / rect.height) / zoom,
            bound = 1 - 1 / zoom;
          setPan([
            Math.max(-limit * bound, Math.min(limit * bound, d.ox - dx * unit)),
            Math.max(-height * bound, Math.min(height * bound, d.oy - dy * unit)),
          ]);
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onClickCapture={(e) => {
          if (moved.current) {
            e.preventDefault();
            e.stopPropagation();
            moved.current = false;
          }
        }}
      >
        {board.tiles.map(
          (t, i) =>
            t.terrain !== 'sea' && (
              <polygon
                key={i}
                points={points[i]}
                fill="none"
                stroke="#769fa6"
                strokeWidth="8"
                strokeLinejoin="round"
                transform="translate(0 1.5)"
              />
            ),
        )}
        {board.tiles.map((t, i) => (
          <Land
            key={i}
            tile={t}
            focusResource={focusResource}
            points={points[i]}
            robber={robber === i}
            pirate={g?.sea?.pirate === i}
            hit={rolled === t.number && rolled > 0}
            selectable={tool === 'robber' && legal.includes(i)}
            focused={focusTile === i}
            inspected={inspected?.index === i}
            navigate={(e) => navigate(i, e)}
            inspect={(anchor) => {
              setFocusTile(i);
              setInspected(inspected?.index === i ? null : { index: i, anchor });
              if (anchor.matches(':focus-visible') && inspected?.index !== i)
                requestAnimationFrame(() =>
                  stage.current
                    ?.querySelector<HTMLButtonElement>('.hex-info button')
                    ?.focus({ preventScroll: true }),
                );
            }}
            index={i}
          />
        ))}
        {board.ports.map(({ edge, kind }) => {
          const e = board.edges[edge],
            a = board.vertices[e.a],
            b = board.vertices[e.b],
            mid = edgePosition(edge),
            t = board.tiles[e.tiles[0]],
            dx = mid.x - t.x * scale,
            dy = mid.y - t.y * scale,
            len = Math.hypot(dx, dy),
            x = mid.x + (dx / len) * 27,
            y = mid.y + (dy / len) * 27;
          return (
            <g key={edge} className="port" pointerEvents="none">
              <title>
                {kind === 'any' ? 'Универсальный порт 3:1' : names[kind] + ' · порт 2:1'}
              </title>
              {[a, b].map((v, i) => (
                <path
                  key={i}
                  d={'M' + v.x * scale + ' ' + v.y * scale + ' L' + x + ' ' + y}
                  fill="none"
                  stroke="#758f8d"
                  strokeWidth="1.9"
                  strokeDasharray="3.5 2"
                />
              ))}
              <g transform={'translate(' + x + ' ' + y + ')'}>
                <rect
                  x="-19"
                  y="-9"
                  width="38"
                  height="18"
                  rx="7"
                  fill="#eff3e9"
                  stroke="#819b99"
                  strokeWidth="1"
                />
                {kind === 'any' ? (
                  <Icon name="anchor" x={-16.5} y={-6} width={12} height={12} color="#496874" />
                ) : (
                  <ResourceIcon kind={kind} x={-18} y={-8} width={16} height={16} />
                )}
                <text
                  x="6"
                  y="3.6"
                  fill="#355159"
                  textAnchor="middle"
                  fontSize="10.6"
                  fontWeight="750"
                >
                  {kind === 'any' ? '3:1' : '2:1'}
                </text>
              </g>
            </g>
          );
        })}
        {g?.roads.map((owner, i) => {
          if (owner < 0) return null;
          const p = edgePosition(i),
            c = colors[g.players[owner].color];
          return (
            <g
              key={i}
              pointerEvents="none"
              transform={'translate(' + p.x + ' ' + p.y + ') rotate(' + p.angle + ')'}
            >
              {g.sea?.ships[i] ? (
                <>
                  <path
                    d="M-17 0q12-13 30-4l4 4-5 5q-17 6-29-5Z"
                    fill={c}
                    stroke="#32424a"
                    strokeWidth="2"
                  />
                  <path d="M-8 0H8" stroke="#fff9dd" strokeWidth="2" strokeLinecap="round" />
                </>
              ) : (
                <>
                  <path d="M-23 0H23" stroke="#34464a" strokeWidth="8.5" strokeLinecap="round" />
                  <path d="M-23 0H23" stroke={c} strokeWidth="5.5" strokeLinecap="round" />
                </>
              )}
            </g>
          );
        })}
        {g?.buildings.map(
          (b, i) =>
            b && (
              <g
                key={i}
                pointerEvents="none"
                transform={
                  'translate(' +
                  board.vertices[i].x * scale +
                  ' ' +
                  board.vertices[i].y * scale +
                  ')'
                }
              >
                <House color={colors[g.players[b.owner].color]} city={b.city} />
              </g>
            ),
        )}
        {openings.flatMap((pair, seat) =>
          pair.map((i) => (
            <g
              key={i}
              transform={
                'translate(' + board.vertices[i].x * scale + ' ' + board.vertices[i].y * scale + ')'
              }
            >
              <title>{'Два старта игрока ' + (seat + 1)}</title>
              <circle r="10.5" fill={colors[seat]} stroke="#fff8e6" strokeWidth="3" />
              <text y="4" textAnchor="middle" fill="#243239" fontSize="12" fontWeight="750">
                {seat + 1}
              </text>
            </g>
          )),
        )}
        {tool &&
          tool !== 'robber' &&
          legal.map((i) => (
            <Site
              key={i}
              tool={tool}
              index={i}
              {...(tool === 'road' || tool === 'ship' || tool === 'moveShip'
                ? edgePosition(i)
                : vertexPosition(i))}
              color={color}
              onPick={() => onPick?.(i)}
            />
          ))}
        {Array.from(direct, ([key, { kinds, at }]) => (
          <Site
            key={key}
            direct
            tool={kinds[0]}
            index={at}
            {...(key[0] === 'e' ? edgePosition(at) : vertexPosition(at))}
            color={color}
            onPick={() => onBuild?.(kinds, at)}
          />
        ))}
      </svg>
      {inspected && board.tiles[inspected.index] && (
        <HexInfo
          tile={board.tiles[inspected.index]}
          anchor={inspected.anchor}
          blocked={robber === inspected.index}
          pirate={g?.sea?.pirate === inspected.index}
          balanced={balanced}
          close={() => {
            setInspected(null);
            inspected.anchor.focus({ preventScroll: true });
          }}
          onMove={
            tool === 'robber' && legal.includes(inspected.index)
              ? () => {
                  onPick?.(inspected.index);
                  setInspected(null);
                }
              : undefined
          }
        />
      )}
      <div className="map-zoom" role="group" aria-label="Масштаб карты">
        <button
          aria-label="Уменьшить карту"
          disabled={zoom <= 1}
          onClick={() => changeZoom(zoom - 0.5)}
        >
          −
        </button>
        <button
          className="zoom-reset"
          aria-label="Сбросить масштаб"
          disabled={zoom === 1}
          onClick={() => changeZoom(1)}
        >
          {zoom * 100}%
        </button>
        <button
          aria-label="Увеличить карту"
          disabled={zoom >= 3}
          onClick={() => changeZoom(zoom + 0.5)}
        >
          +
        </button>
      </div>
    </div>
  );
}
export function Swatch({ color }: { color: number }) {
  return (
    <span className="swatch" style={{ backgroundColor: colors[color] }}>
      <Icon name="settlement" />
    </span>
  );
}
