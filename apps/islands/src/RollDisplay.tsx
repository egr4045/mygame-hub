import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { tableNow, rollTiming } from './tableClock';
import type { GameView } from './game';

const layouts = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
const faces = [
  [0, 0],
  [0, 90],
  [90, 0],
  [-90, 0],
  [0, -90],
  [0, 180],
];
const { lead, duration, settled } = rollTiming;

function Face({ value }: { value: number }) {
  return (
    <span className="die">
      {Array.from({ length: 9 }, (_, i) => (
        <i key={i} className={layouts[value].includes(i) ? 'dot' : ''} />
      ))}
    </span>
  );
}

function Cube() {
  return (
    <div className="die-space">
      <div className="roll-cube">
        {faces.map(([x, y], i) => (
          <div
            key={i}
            className="cube-face"
            style={{ transform: 'rotateX(' + x + 'deg) rotateY(' + y + 'deg) translateZ(18px)' }}
          >
            <Face value={i + 1} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function RollDisplay({ dice, event }: { dice: number[]; event: GameView['lastRoll'] }) {
  const [a, b] = dice,
    id = event?.id,
    at = event?.at;
  const tray = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  useLayoutEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!at || !id || !a || !b || !tray.current || motion.matches) {
      setPlaying(false);
      return;
    }
    // Every client joins the same throw at its current position, including late arrivals.
    const elapsed = tableNow() - (at + lead);
    if (elapsed >= duration || elapsed < -lead - 1000) {
      setPlaying(false);
      return;
    }
    const timing: KeyframeAnimationOptions = { duration, fill: 'both' };
    const animations = [
      tray.current.animate(
        [
          { opacity: 0, offset: 0 },
          { opacity: 1, offset: 0.1 },
          { opacity: 1, offset: 0.88 },
          { opacity: 0, offset: 1 },
        ],
        timing,
      ),
    ];
    tray.current.querySelectorAll<HTMLElement>('.roll-cube').forEach((el, i) => {
      const [x, y] = faces[[a, b][i] - 1];
      const spin = (id + i) % 2 ? 1 : -1;
      const pose = (height: number, rx: number, ry: number, rz: number) =>
        'translateY(' +
        height +
        'px) rotateZ(' +
        rz +
        'deg) rotateY(' +
        (ry - y) +
        'deg) rotateX(' +
        (rx - x) +
        'deg)';
      animations.push(
        el.animate(
          [
            { transform: pose(7, -360, spin * -520, spin * -30), offset: 0 },
            { transform: pose(-11, -210, spin * -260, spin * 23), offset: 0.28 },
            { transform: pose(3, -75, spin * -96, spin * -11), offset: 0.54 },
            { transform: pose(-3, -22, spin * -24, spin * 5), offset: 0.65 },
            { transform: pose(0, 0, 0, 0), offset: settled },
            { transform: pose(0, 0, 0, 0) },
          ],
          timing,
        ),
      );
    });
    const start = performance.now() - elapsed;
    animations.forEach((animation) => {
      animation.startTime = start;
    });
    setPlaying(true);
    const finish = () => setPlaying(false);
    const timer = window.setTimeout(finish, duration - elapsed);
    motion.addEventListener('change', finish);
    return () => {
      window.clearTimeout(timer);
      motion.removeEventListener('change', finish);
      animations.forEach((animation) => animation.cancel());
    };
  }, [a, b, id, at]);
  if (!a || !b) return null;
  return (
    <>
      <div
        className={'dice' + (playing ? ' rolling' : '')}
        role="img"
        aria-label={'Выпало ' + (a + b) + ' (' + a + ' и ' + b + ')'}
      >
        <Face value={a} />
        <Face value={b} />
        <strong className="roll-total" aria-hidden="true">
          {playing ? '…' : a + b}
        </strong>
      </div>
      {event &&
        createPortal(
          <div
            ref={tray}
            className="roll-toast"
            data-playing={playing}
            data-roll-id={id}
            aria-hidden="true"
          >
            <Cube />
            <Cube />
          </div>,
          document.body,
        )}
    </>
  );
}
