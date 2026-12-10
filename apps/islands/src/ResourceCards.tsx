import { useState, type ReactNode } from 'react';
import { resources, names, type Hand, type Resource } from './board';
import { ResourceIcon, resourceStyle } from './Symbols';
export function resourceLabel(h: Hand) {
  return resources
    .filter((r) => h[r])
    .map((r) => names[r] + ' ×' + h[r])
    .join(', ');
}
export function useResourceFocus() {
  const [pinned, setPinned] = useState<Resource | null>(null),
    [pointed, setPointed] = useState<Resource | null>(null);
  return {
    active: pointed ?? pinned,
    pinned,
    point: setPointed,
    toggle: (r: Resource) => setPinned((v) => (v === r ? null : r)),
    clear: () => {
      setPinned(null);
      setPointed(null);
    },
  };
}
export type ResourceFocus = ReturnType<typeof useResourceFocus>;
export function ResourceControl({
  kind,
  focus,
  className,
  label,
  children,
}: {
  kind: Resource;
  focus: ResourceFocus;
  className: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={className}
      data-kind={kind}
      style={resourceStyle(kind)}
      aria-label={label}
      aria-pressed={focus.pinned === kind}
      title={label + ' · Подсветить на карте'}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') focus.point(kind);
      }}
      onPointerLeave={() => focus.point(null)}
      onFocus={(e) => {
        if (e.currentTarget.matches(':focus-visible')) focus.point(kind);
      }}
      onBlur={() => focus.point(null)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') focus.clear();
      }}
      onClick={() => focus.toggle(kind)}
    >
      {children}
    </button>
  );
}
export function ResourceCards({ cards, focus }: { cards: Hand; focus: ResourceFocus }) {
  return (
    <div className="resource-cards">
      {resources.map((r) => (
        <ResourceControl
          key={r}
          className="resource-card"
          kind={r}
          focus={focus}
          label={names[r] + ' · ' + cards[r]}
        >
          <ResourceIcon kind={r} />
          <span className="card-caption">
            <span>{names[r]}</span>
            <b>{cards[r]}</b>
          </span>
        </ResourceControl>
      ))}
    </div>
  );
}
export function Cost({ cost }: { cost: Hand }) {
  return (
    <span className="cost" aria-label={resourceLabel(cost)}>
      {resources
        .filter((r) => cost[r] > 0)
        .map((r) => (
          <span key={r} title={names[r] + ' ×' + cost[r]}>
            <ResourceIcon kind={r} />
            {cost[r] > 1 && <b>{cost[r]}</b>}
          </span>
        ))}
    </span>
  );
}
export function cardCount(n: number) {
  const tens = n % 100,
    units = n % 10;
  return (
    n +
    ' ' +
    (tens >= 11 && tens <= 14
      ? 'карт'
      : units === 1
        ? 'карта'
        : units >= 2 && units <= 4
          ? 'карты'
          : 'карт')
  );
}
