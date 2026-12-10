import { useLayoutEffect, useRef, useState } from 'react';
import { placeName } from './atlas';
import coords from './printedBoard.json';
import type { View } from './types';

const positions: Record<string, number[]> = coords;
const centers: Record<string, string> = {
  Europe: 'East Germany',
  Africa: 'Zaire',
  Asia: 'Thailand',
  MiddleEast: 'Iraq',
  CentralAmerica: 'Honduras',
  SouthAmerica: 'Bolivia',
};
export function PrintedMap({
  game,
  archive,
  guideCountry,
  region,
  selected,
  select,
}: {
  game: View;
  archive: boolean;
  guideCountry: string | null;
  region: string;
  selected: string;
  select: (country: string) => void;
}) {
  const [zoom, setZoom] = useState(2);
  const viewport = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const v = viewport.current,
      s = sheet.current;
    if (!v || !s) return;
    const [x, y] = positions[centers[region]!]!;
    v.scrollLeft = zoom === 1 ? 0 : (x! / 5100) * s.clientWidth - v.clientWidth / 2;
    v.scrollTop = zoom === 1 ? 0 : (y! / 3300) * s.clientHeight - v.clientHeight / 2;
  }, [zoom, region]);
  return (
    <>
      <div className="printTools">
        <span>
          {archive ? 'Оригинальное поле' : 'Связи стран · цифра у названия — стабильность'}
        </span>
        <div aria-label="Масштаб поля">
          {[1, 2, 3].map((z) => (
            <button key={z} aria-pressed={z === zoom} onClick={() => setZoom(z)}>
              {z === 1 ? 'Обзор' : z + '×'}
            </button>
          ))}
        </div>
      </div>
      <div ref={viewport} className="printViewport" tabIndex={0} aria-label="Прокручиваемое поле">
        <div
          ref={sheet}
          className={'printSheet' + (archive ? '' : ' worldSheet')}
          style={{ width: zoom * 100 + '%', minWidth: zoom === 1 ? '100%' : zoom * 660 }}
        >
          {archive ? (
            <img
              draggable={false}
              src={import.meta.env.BASE_URL + 'deluxe/board.webp'}
              alt="Архивное поле расширенного издания на английском"
            />
          ) : (
            <svg className="worldLinks" viewBox="0 0 5100 3300" aria-hidden="true">
              {game.board.flatMap((c) =>
                c.neighbors
                  .filter((n) => n > c.name && positions[n])
                  .map((n) => {
                    const a = positions[c.name]!,
                      b = positions[n]!;
                    return <line key={c.name + n} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />;
                  }),
              )}
            </svg>
          )}
          {game.board.map((c) => {
            const [x, y] = positions[c.name]!;
            const legal = game.actions.some((a) => a.country === c.name);
            return (
              <button
                key={c.name}
                data-guided={guideCountry === c.name || undefined}
                aria-label={placeName(c.name)}
                title={placeName(c.name) + ' · США ' + c.us + ' / СССР ' + c.ussr}
                className={
                  'printPin ' + (legal ? 'legal ' : '') + (selected === c.name ? 'selected' : '')
                }
                style={{ left: (x! / 5100) * 100 + '%', top: (y! / 3300) * 100 + '%' }}
                aria-pressed={selected === c.name}
                onClick={() => select(c.name)}
              >
                {!archive && (
                  <strong>
                    {c.keyState ? '★ ' : ''}
                    {placeName(c.name)} · {c.stability}
                    {c.neighbors
                      .filter((n) => n === 'US' || n === 'USA' || n === 'USSR')
                      .map((n) => (
                        <small key={n}> ↔ {placeName(n)}</small>
                      ))}
                  </strong>
                )}
                <span className={c.us - c.ussr >= c.stability ? 'controlled' : ''}>
                  {c.us || ''}
                </span>
                <span className={c.ussr - c.us >= c.stability ? 'controlled' : ''}>
                  {c.ussr || ''}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}
