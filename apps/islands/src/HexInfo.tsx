import { useLayoutEffect, useRef } from 'react';
import { names, pips, type Tile } from './board';
import { ResourceBadge, RobberIcon } from './Symbols';

export function HexInfo({
  tile,
  anchor,
  blocked,
  pirate,
  balanced,
  close,
  onMove,
}: {
  tile: Tile;
  anchor: SVGGElement;
  blocked: boolean;
  pirate: boolean;
  balanced: boolean;
  close: () => void;
  onMove: (() => void) | undefined;
}) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const card = ref.current,
      stage = card?.parentElement;
    if (!card || !stage) return;
    const place = () => {
      if (window.matchMedia('(max-width:760px)').matches) return;
      const box = stage.getBoundingClientRect(),
        hex = anchor.getBoundingClientRect();
      const cx = hex.left + hex.width / 2 - box.left,
        cy = hex.top + hex.height / 2 - box.top;
      const w = card.offsetWidth,
        h = card.offsetHeight,
        gap = 9;
      const right = hex.right - box.left + gap,
        left = hex.left - box.left - w - gap;
      const side = right + w <= box.width - gap ? right : left >= gap ? left : null;
      const x = side ?? cx - w / 2;
      const y =
        side !== null
          ? cy - h / 2
          : cy < box.height / 2
            ? hex.bottom - box.top + gap
            : hex.top - box.top - h - gap;
      card.style.setProperty('--hint-x', Math.max(gap, Math.min(box.width - w - gap, x)) + 'px');
      card.style.setProperty('--hint-y', Math.max(gap, Math.min(box.height - h - gap, y)) + 'px');
    };
    const observer = new ResizeObserver(place);
    observer.observe(card);
    observer.observe(stage);
    place();
    return () => observer.disconnect();
  }, [anchor]);
  const ways = pips(tile.number);
  return (
    <section
      ref={ref}
      className="hex-info"
      role="dialog"
      aria-label={'Гекс · ' + names[tile.terrain]}
    >
      <div className="hex-info-head">
        <ResourceBadge kind={tile.terrain} />
        <strong>{names[tile.terrain]}</strong>
        <button type="button" aria-label="Закрыть подсказку" onClick={close}>
          ×
        </button>
      </div>
      {ways > 0 ? (
        <>
          <div className="hex-roll">
            <span className={'hex-chip' + (ways === 5 ? ' hot' : '')}>
              <b>{tile.number}</b>
              <span aria-hidden="true">{'•'.repeat(ways)}</span>
            </span>
            <div>
              <b>Сумма двух кубиков</b>
              <small>
                {ways} из 36 сочетаний ·{' '}
                {((ways / 36) * 100).toLocaleString('ru-RU', { maximumFractionDigits: 1 })}%
              </small>
            </div>
          </div>
          <p>
            Каждая точка — один способ набрать {tile.number} на двух кубиках. Больше точек — чаще
            выпадает число.
          </p>
          {balanced && (
            <p className="hex-note">
              Процент указан для обычных кубиков. За столом включены сбалансированные броски.
            </p>
          )}
          <p>
            {tile.terrain === 'gold'
              ? 'Золото даёт ресурс на выбор. За соседнее поселение — 1 карта, за город — 2.'
              : 'Соседнее поселение получает 1 карту ресурса, город — 2.'}
          </p>
        </>
      ) : (
        <p>
          {tile.terrain === 'sea'
            ? 'Море без жетона. По его рёбрам можно прокладывать путь кораблями.'
            : 'У пустыни нет числа. Ни один бросок не приносит с неё ресурсов.'}
        </p>
      )}
      {blocked && (
        <div className="hex-block">
          <b>
            <RobberIcon width={16} height={19} />
            Здесь разбойник
          </b>
          <span>
            {tile.number ? 'Добыча остановлена. ' : ''}При переносе можно украсть 1 случайный ресурс
            у соперника с постройкой у нового гекса.
          </span>
        </div>
      )}
      {pirate && (
        <div className="hex-block">
          <b>Здесь пират</b>
          <span>Он мешает строить и перемещать корабли на рёбрах этого гекса.</span>
        </div>
      )}
      {onMove && (
        <button className="primary hex-move" onClick={onMove}>
          {tile.terrain === 'sea' ? 'Переместить пирата сюда' : 'Переместить разбойника сюда'}
        </button>
      )}
    </section>
  );
}
