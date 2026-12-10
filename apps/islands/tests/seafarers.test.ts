import { it, expect } from 'vitest';
import {
  generateSeaBoard,
  balancedOpenings,
  randomFrom,
  hand,
  resources,
  yieldAt,
} from '../src/board';
import { apply, createGame, points, shipDestinations, sites, stock, victims } from '../src/game';
import { botMove } from '../src/bot';
import { defaults } from '../src/commands';

function fixture(n = 4) {
  const settings = defaults(281, n, 'sea');
  return createGame(
    Array.from({ length: n }, (_, i) => ({ id: String(i), name: 'P' + i, bot: true, color: i })),
    settings,
    randomFrom(401),
  );
}
it('keeps the balanced mainland draft and separates the three foreign islands by water', () => {
  for (const seats of [4, 6])
    for (let seed = 0; seed < 64; seed++) {
      const b = generateSeaBoard(seed, seats);
      const pairs = balancedOpenings(b, seats)!;
      expect(pairs.length).toBe(seats);
      expect(new Set(pairs.map(([a, c]) => yieldAt(b, a) + yieldAt(b, c))).size).toBe(1);
      for (const p of pairs.flat())
        expect(b.vertices[p].tiles.every((t) => !b.tiles[t].island)).toBe(true);
      for (const id of [1, 2, 3]) {
        const land = b.tiles.filter((t) => t.island === id);
        expect(land).toHaveLength(3);
        expect(land.every((t) => t.neighbors.some((n) => b.tiles[n].island === id))).toBe(true);
        expect(
          land.every((t) =>
            t.neighbors.every((n) => b.tiles[n].terrain === 'sea' || b.tiles[n].island === id),
          ),
        ).toBe(true);
      }
    }
});
it('scores the first foreign colony once and gives its owner the choice on gold production', () => {
  const g = fixture(),
    t = g.board.tiles.find((t) => t.terrain === 'gold')!;
  g.buildings[t.vertices[0]] = { owner: 1, city: true };
  g.buildings[t.vertices[3]] = { owner: 1, city: false };
  expect(points(g, 1)).toBe(5);
  g.phase = 'roll';
  const a = Math.max(1, t.number - 6),
    b = t.number - a,
    rolls = [(a - 0.5) / 6, (b - 0.5) / 6];
  apply(g, 0, { type: 'roll' }, () => rolls.shift()!);
  expect(g.phase).toBe('gold');
  expect(g.sea!.gold[1]).toBe(3);
  expect(() => apply(g, 0, { type: 'gold', resource: 'wood' })).toThrow();
  for (const r of ['wood', 'ore', 'grain'] as const) apply(g, 1, { type: 'gold', resource: r });
  expect(g.resourceEvents!.filter((e) => e.action === 'gold').flatMap((e) => e.moves)).toEqual(
    ['wood', 'ore', 'grain'].map((kind) => ({
      from: { hex: g.board.tiles.indexOf(t) },
      to: 1,
      kind,
      count: 1,
    })),
  );
  expect(g.phase).toBe('action');
  expect(g.players[1].cards.wood).toBeGreaterThan(0);
});
it('limits ship relocation to one old open ship and lets the pirate block and raid its coast', () => {
  const g = fixture();
  g.phase = 'action';
  g.players[0].cards = hand(8);
  const port = g.board.ports.find(
    (p) =>
      g.board.vertices[g.board.edges[p.edge].a].edges.filter((i) => {
        const adjacent = g.board.edges[i].tiles;
        return (
          !adjacent.includes(g.sea!.pirate) &&
          adjacent.some((t) => g.board.tiles[t].terrain === 'sea')
        );
      }).length >= 2,
  )!;
  const { a } = g.board.edges[port.edge];
  g.buildings[a] = { owner: 0, city: false };
  const e = sites(g, 0, 'ship').find((i) =>
    g.board.edges[i].tiles.some((t) => g.board.tiles[t].terrain === 'sea'),
  )!;
  apply(g, 0, { type: 'build', kind: 'ship', at: e });
  expect(stock(g, 0).ship).toBe(14);
  expect(stock(g, 0).road).toBe(15);
  expect(shipDestinations(g, 0, e)).toEqual([]);
  g.sea!.built = [];
  const dest = shipDestinations(g, 0, e)[0];
  expect(dest).toBeDefined();
  apply(g, 0, { type: 'relocate', from: e, to: dest });
  expect(g.roads[e]).toBe(-1);
  expect(g.roads[dest]).toBe(0);
  expect(shipDestinations(g, 0, dest)).toEqual([]);
  const water = g.board.edges[dest].tiles.find((t) => g.board.tiles[t].terrain === 'sea')!;
  g.phase = 'robber';
  g.turn = g.active = 1;
  apply(g, 1, { type: 'robber', at: water });
  expect(victims(g, 1)).toContain(0);
  apply(g, 1, { type: 'steal', player: 0 });
  g.turn = g.active = 0;
  g.sea!.moved = false;
  expect(shipDestinations(g, 0, dest)).toEqual([]);
  expect(sites(g, 0, 'ship').every((e) => !g.board.edges[e].tiles.includes(water))).toBe(true);
});
it('finishes three- and six-seat maritime games and conserves the finite bank', () => {
  for (const n of [3, 6]) {
    const g = fixture(n),
      rng = randomFrom(177 + n);
    for (let step = 0; step < 6500 && g.phase !== 'won'; step++) {
      const i =
        g.phase === 'gold'
          ? g.sea!.gold.findIndex(Boolean)
          : g.phase === 'discard'
            ? g.owed.findIndex(Boolean)
            : g.active;
      apply(g, i, botMove(g, i), rng);
    }
    expect(g.phase).toBe('won');
    expect(g.sea!.ships.some(Boolean)).toBe(true);
    for (const r of resources)
      expect(g.players.reduce((sum, p) => sum + p.cards[r], g.bank[r])).toBe(n === 3 ? 19 : 24);
  }
}, 30000);
