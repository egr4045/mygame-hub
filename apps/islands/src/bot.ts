import { hand, resources, total, yieldAt, type Hand, type Resource } from './board';
import {
  canPay,
  costs,
  points,
  rates,
  robberSites,
  sites,
  stock,
  victims,
  type Game,
  type Build,
} from './game';
import type { Command } from './commands';
function siteScore(g: Game, i: number, v: number) {
  const own = new Set(
    g.board.tiles
      .filter((t) => t.vertices.some((v) => g.buildings[v]?.owner === i))
      .map((t) => t.terrain),
  );
  const ts = g.board.vertices[v].tiles.map((t) => g.board.tiles[t]);
  return (
    yieldAt(g.board, v) +
    new Set(ts.map((t) => t.terrain)).size * 0.7 +
    ts.filter((t) => t.terrain !== 'sea' && t.terrain !== 'desert' && !own.has(t.terrain)).length *
      1.6 +
    (g.sea &&
    ts.some(
      (t) =>
        !!t.island &&
        !g.board.tiles.some(
          (h) => h.island === t.island && h.vertices.some((v) => g.buildings[v]?.owner === i),
        ),
    )
      ? 10
      : 0)
  );
}
function best<T>(items: readonly T[], value: (item: T) => number) {
  return [...items].sort((a, b) => value(b) - value(a))[0];
}
function roadScore(g: Game, i: number, e: number, ship = false) {
  const { a, b } = g.board.edges[e];
  const frontier = [a, b];
  const seen = new Set(frontier);
  for (let depth = 0; depth <= 3; depth++) {
    const available = frontier.filter(
      (v) =>
        !g.buildings[v] &&
        g.board.vertices[v].tiles.some(
          (t) => g.board.tiles[t].terrain !== 'sea' && (!ship || !!g.board.tiles[t].island),
        ) &&
        g.board.vertices[v].neighbors.every((n) => !g.buildings[n]),
    );
    if (available.length) return Math.max(...available.map((v) => siteScore(g, i, v))) - depth * 6;
    for (const v of frontier.splice(0)) {
      if (g.buildings[v] && g.buildings[v]?.owner !== i) continue;
      for (const ei of g.board.vertices[v].edges) {
        if (ei === e || g.roads[ei] >= 0) continue;
        const edge = g.board.edges[ei];
        if (
          ship
            ? edge.tiles.includes(g.sea!.pirate) ||
              (edge.tiles.length === 2 &&
                !edge.tiles.some((t) => g.board.tiles[t].terrain === 'sea'))
            : edge.tiles.every((t) => g.board.tiles[t].terrain === 'sea')
        )
          continue;
        const n = edge.a === v ? edge.b : edge.a;
        if (!seen.has(n)) {
          seen.add(n);
          frontier.push(n);
        }
      }
    }
  }
  return -30;
}
export function botMove(g: Game, i: number): Command {
  const p = g.players[i],
    cards = p.cards;
  if (g.phase === 'gold')
    return {
      type: 'gold',
      resource: best(
        resources.filter((r) => g.bank[r] > 0),
        (r) => -cards[r],
      ),
    };
  if (g.phase === 'discard') {
    const drop = hand();
    for (let n = 0; n < g.owed[i]; n++) {
      const r = best(resources, (r) => cards[r] - drop[r]);
      drop[r]++;
    }
    return { type: 'discard', cards: drop };
  }
  if (g.phase === 'robber')
    return {
      type: 'robber',
      at: best(robberSites(g, i), (v) =>
        g.board.tiles[v].vertices.reduce((s, n) => {
          const b = g.buildings[n];
          return (
            s + (b ? (b.owner === i ? -8 : 1 + points(g, b.owner) * 0.4) * (b.city ? 2 : 1) : 0)
          );
        }, 0),
      ),
    };
  if (g.phase === 'steal')
    return { type: 'steal', player: best(victims(g, i), (j) => total(g.players[j].cards)) };
  if (g.phase === 'roll') return { type: 'roll' };
  const build = (kind: Build): Command | null => {
    const legal = sites(g, i, kind);
    return legal.length
      ? {
          type: 'build',
          kind,
          at: best(legal, (j) =>
            kind === 'road' || kind === 'ship'
              ? roadScore(g, i, j, kind === 'ship')
              : siteScore(g, i, j),
          ),
        }
      : null;
  };
  if (g.phase === 'setupSettlement') return build('settlement')!;
  const route = () => {
    const road = build('road'),
      ship = g.sea ? build('ship') : null;
    if (road?.type === 'build' && ship?.type === 'build')
      return roadScore(g, i, ship.at, true) >= roadScore(g, i, road.at) ? ship : road;
    return ship ?? road;
  };
  if (g.phase === 'freeRoad' || g.phase === 'setupRoad') return route() ?? { type: 'skipRoads' };
  if (g.phase === 'action' && !g.used) {
    if (p.dev.includes('knight')) return { type: 'play', card: 'knight', pick: [] };
    if (p.dev.includes('monopoly'))
      return { type: 'play', card: 'monopoly', pick: [best(resources, (r) => -g.bank[r])] };
    if (p.dev.includes('plenty') && total(g.bank)) {
      const pick: Resource[] = [];
      for (let n = 0; n < Math.min(2, total(g.bank)); n++)
        pick.push(
          best(
            resources.filter((r) => g.bank[r] > pick.filter((k) => k === r).length),
            (r) => -cards[r] - pick.filter((k) => k === r).length,
          ),
        );
      return { type: 'play', card: 'plenty', pick };
    }
    if (
      p.dev.includes('roads') &&
      (sites({ ...g, phase: 'freeRoad' }, i, 'road').length ||
        sites({ ...g, phase: 'freeRoad' }, i, 'ship').length)
    )
      return { type: 'play', card: 'roads', pick: [] };
  }
  const city = build('city'),
    settlement = build('settlement');
  if (city || settlement) return city ?? settlement!;
  if (g.deck.length && canPay(cards, costs.buy)) return { type: 'buy' };
  const road = route();
  if (road) return road;
  if (g.phase === 'action') {
    const supply = stock(g, i);
    const goals: Hand[] = [];
    if (supply.city && g.buildings.some((b) => b?.owner === i && !b.city)) goals.push(costs.city);
    if (
      supply.settlement &&
      g.board.vertices.some(
        (v, j) =>
          !g.buildings[j] &&
          v.edges.some((e) => g.roads[e] === i) &&
          v.neighbors.every((n) => !g.buildings[n]),
      )
    )
      goals.push(costs.settlement);
    if (g.deck.length) goals.push(costs.buy);
    if (supply.road) goals.push(costs.road);
    if (supply.ship) goals.push(costs.ship);
    goals.sort((a, b) =>
      resources.reduce(
        (n, r) => n + Math.max(0, a[r] - cards[r]) - Math.max(0, b[r] - cards[r]),
        0,
      ),
    );
    const rate = rates(g, i);
    for (const goal of goals) {
      const give = resources.filter((r) => cards[r] - goal[r] >= rate[r]);
      const needs = resources.filter((r) => goal[r] > cards[r] && g.bank[r]);
      if (give.length && needs.length)
        return { type: 'bank', give: best(give, (r) => cards[r] - rate[r]), get: needs[0] };
    }
  }
  return { type: 'end' };
}
