import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ResourceIcon, resourceStyle } from './Symbols';
import type { Resource } from './board';
import type { ResourceEvent, ResourceSource } from './resourceEvents';
import { rollTiming, tableNow } from './tableClock';

const travel = 960;
const stagger = (index: number) => Math.min(index, 6) * 70;
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));
type Point = { x: number; y: number; clipped: boolean; node: Element };
type Seats = readonly { name: string }[];

function anchor(place: ResourceSource, kind: Resource | null, me: number): Point | null {
  let node: Element | null;
  if (typeof place === 'object') {
    node = document.querySelector('[data-hex="' + place.hex + '"] .resource-icon');
  } else if (place === 'bank') {
    node =
      (kind && document.querySelector('details[open] .bank-pile[data-kind="' + kind + '"]')) ||
      document.querySelector('[data-bank-anchor]');
  } else if (place === me) {
    node =
      (kind && document.querySelector('.hand-bar .resource-card[data-kind="' + kind + '"]')) ||
      document.querySelector('.hand-bar .section-title');
  } else {
    node = document.querySelector('[data-seat="' + place + '"] .swatch');
  }
  if (!node) return null;
  const rect = node.getBoundingClientRect();
  let x = rect.left + rect.width / 2,
    y = rect.top + rect.height / 2;
  const originX = x,
    originY = y;
  for (const selector of ['.map-stage', '.seat-strip', '.game-side']) {
    const bounds = node.closest(selector)?.getBoundingClientRect();
    if (bounds?.width && bounds.height) {
      x = clamp(x, bounds.left + 5, bounds.right - 5);
      y = clamp(y, bounds.top + 5, bounds.bottom - 5);
    }
  }
  x = clamp(x, 24, window.innerWidth - 24);
  y = clamp(y, 30, window.innerHeight - 34);
  return { x, y, node, clipped: Math.abs(x - originX) + Math.abs(y - originY) > 10 };
}

function placeName(p: ResourceSource, me: number, players: Seats) {
  if (typeof p === 'object') return 'Гекс';
  return p === 'bank' ? 'Банк' : p === me ? 'Вы' : players[p]?.name;
}

function FlightGroup({
  event,
  start,
  me,
  players,
}: {
  event: ResourceEvent;
  start: number;
  me: number;
  players: Seats;
}) {
  // Snapshots may arrive several times during a flight. A keyed batch is immutable.
  const [moves] = useState(event.moves);
  const [finished, setFinished] = useState(false);
  const layer = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = layer.current;
    if (!root) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const arrivals = new Map<Element, Animation>();
    let frame = 0;
    const draw = () => {
      const elapsed = tableNow() - start;
      if (elapsed >= travel + stagger(moves.length - 1)) {
        setFinished(true);
        return;
      }
      const cache = new Map<string, Point | null>();
      const point = (p: ResourceSource, kind: Resource | null) => {
        const key = (typeof p === 'object' ? 'hex' + p.hex : p) + '/' + kind;
        if (!cache.has(key)) cache.set(key, anchor(p, kind, me));
        return cache.get(key);
      };
      moves.forEach((move, i) => {
        const chip = root.children[i] as HTMLElement;
        const t = (elapsed - stagger(i)) / travel;
        if (t <= 0 || t >= 1) {
          chip.style.opacity = '0';
          return;
        }
        const from = point(move.from, move.kind),
          to = point(move.to, move.kind);
        if (!from || !to) {
          chip.style.opacity = '0';
          return;
        }
        const progress = clamp((t - 0.08) / 0.77, 0, 1);
        const u = motion.matches ? 1 : progress * progress * (3 - 2 * progress);
        const dx = to.x - from.x,
          dy = to.y - from.y,
          distance = Math.max(1, Math.hypot(dx, dy));
        const arc = Math.sin(Math.PI * u) * Math.min(64, distance * 0.19);
        const x = from.x + dx * u - (dy / distance) * arc,
          y = from.y + dy * u + (dx / distance) * arc;
        const size = motion.matches ? 1 : 0.84 + Math.sin(Math.PI * t) * 0.22;
        chip.style.transform =
          'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%,-50%) scale(' + size + ')';
        chip.style.opacity = String(clamp(Math.min(t / 0.1, (1 - t) / 0.14), 0, 1));
        chip.dataset.label = from.clipped && u < 0.35 ? 'from' : to.clipped && u > 0.52 ? 'to' : '';
        chip.dataset.edge = x < 60 ? 'left' : x > innerWidth - 60 ? 'right' : '';
        if (progress === 1 && !to.clipped && !arrivals.has(to.node)) {
          arrivals.set(
            to.node,
            to.node.animate(
              [{ boxShadow: '0 0 0 2px #4e897fb0' }, { boxShadow: '0 0 0 4px #4e897f00' }],
              { duration: 280, easing: 'ease-out' },
            ),
          );
        }
      });
      frame = requestAnimationFrame(draw);
    };
    const timer = window.setTimeout(draw, Math.max(0, start - tableNow()));
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      arrivals.forEach((a) => a.cancel());
    };
  }, [start, moves, me]);
  if (finished) return null;
  return (
    <div ref={layer} className="flight-group" data-event={event.id}>
      {moves.map((m, i) => (
        <div
          key={i}
          className={'flying-card' + (m.kind ? '' : ' face-down')}
          style={m.kind ? resourceStyle(m.kind) : undefined}
        >
          {m.kind ? <ResourceIcon kind={m.kind} /> : <i className="card-back-mark" />}
          {m.count > 1 && <b className="flight-count">×{m.count}</b>}
          <small className="flight-from">{placeName(m.from, me, players)}</small>
          <small className="flight-to">{placeName(m.to, me, players)}</small>
        </div>
      ))}
    </div>
  );
}

export function ResourceFlights({
  events,
  lastRoll,
  me,
  players,
}: {
  events?: ResourceEvent[];
  lastRoll: { at: number } | null;
  me: number;
  players: Seats;
}) {
  if (!events?.length) return null;
  const now = tableNow();
  let previous = 0;
  const groups = events.map((event) => {
    const afterDice = rollTiming.lead + rollTiming.duration * rollTiming.settled;
    const lastLanding = lastRoll && event.at >= lastRoll.at ? lastRoll.at + afterDice : 0;
    const delay = event.action === 'roll' ? afterDice : 420;
    // Keep rapid payments behind the throw that produced their resources, without a long backlog in Rush.
    const start = Math.max(
      lastLanding,
      event.at + delay,
      Math.min(event.at + 2600, previous + 420),
    );
    previous = start;
    return start + travel + stagger(event.moves.length - 1) > now ? (
      <FlightGroup
        key={me + '/' + event.id + '/' + event.at}
        event={event}
        start={start}
        me={me}
        players={players}
      />
    ) : null;
  });
  return createPortal(
    <div className="resource-flights" aria-hidden="true">
      {groups}
    </div>,
    document.body,
  );
}
