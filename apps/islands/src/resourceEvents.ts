import type { Resource } from './board';
import type { Command } from './commands';

// Numbers identify seats. Hexes only appear as sources, when paying out production.
export type ResourceParty = 'bank' | number;
export type ResourceSource = ResourceParty | { hex: number };
export interface ResourceMove {
  from: ResourceSource;
  to: ResourceParty;
  kind: Resource | null;
  count: number;
}
export interface ResourceEvent {
  id: number;
  at: number;
  action: Command['type'];
  moves: ResourceMove[];
}

export function addMove(
  moves: ResourceMove[],
  from: ResourceSource,
  to: ResourceParty,
  kind: Resource | null,
  count: number,
) {
  if (!count) return;
  const stack = moves.find(
    (m) =>
      m.to === to &&
      m.kind === kind &&
      (m.from === from ||
        (typeof from === 'object' && typeof m.from === 'object' && from.hex === m.from.hex)),
  );
  if (stack) stack.count += count;
  else moves.push({ from, to, kind, count });
}

export function visibleResourceEvents(
  events: ResourceEvent[] | undefined,
  me: number,
): ResourceEvent[] {
  return (events ?? []).map((event) => {
    if (event.action !== 'discard' && event.action !== 'steal') return event;
    const moves: ResourceMove[] = [];
    for (const { from, to, kind, count } of event.moves) {
      // Combine hidden discards into one stack so even their composition stays private.
      addMove(moves, from, to, from === me || to === me ? kind : null, count);
    }
    return { ...event, moves };
  });
}
