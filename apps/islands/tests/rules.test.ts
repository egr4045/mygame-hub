import { describe, it, expect } from 'vitest';
import {
  generateBoard,
  balancedOpenings,
  randomFrom,
  resources,
  hand,
  pips,
  yieldAt,
  total,
} from '../src/board';
import { createGame, apply, view, payout, points, routeLength, sites } from '../src/game';
import { defaults } from '../src/commands';
import { botMove } from '../src/bot';
import type { ResourceMove } from '../src/resourceEvents';
const game = (n = 4, s = 1) =>
  createGame(
    Array.from({ length: n }, (_, i) => ({ id: String(i), name: 'P' + i, bot: true, color: i })),
    defaults(s, n),
    randomFrom(s),
  );
describe('island generation', () => {
  it('generates reproducible terrain, legal ports, separated hot numbers and a feasible opening draft', () => {
    for (const size of [4, 6, 8])
      for (let s = 0; s < 125; s++) {
        const b = generateBoard(s, size);
        expect(b.tiles.length).toBe(size === 4 ? 19 : size === 6 ? 30 : 37);
        const endpoints = b.ports.flatMap((p) => [b.edges[p.edge].a, b.edges[p.edge].b]);
        expect(new Set(endpoints).size).toBe(endpoints.length);
        for (const tile of b.tiles) {
          if (tile.terrain === 'desert') {
            expect(tile.number).toBe(0);
            continue;
          }
          for (const n of tile.neighbors) {
            expect(b.tiles[n].number).not.toBe(tile.number);
            expect(pips(tile.number) + pips(b.tiles[n].number)).toBeLessThan(10);
          }
        }
        const pairs = balancedOpenings(b, size);
        expect(pairs?.length).toBe(size);
        expect(new Set(pairs!.map(([a, c]) => yieldAt(b, a) + yieldAt(b, c))).size).toBe(1);
        const positions = pairs!.flat();
        for (const [a, c] of pairs!) {
          const sum = yieldAt(b, a) + yieldAt(b, c);
          expect(sum).toBeGreaterThanOrEqual(18);
          expect(sum).toBeLessThanOrEqual(20);
        }
        for (const i of positions)
          expect(b.vertices[i].neighbors.every((n) => !positions.includes(n))).toBe(true);
        for (const r of resources) {
          const tiles = b.tiles.filter((t) => t.terrain === r);
          const mean = tiles.reduce((v, t) => v + pips(t.number), 0) / tiles.length;
          expect(mean).toBeGreaterThanOrEqual(2.65);
          expect(mean).toBeLessThanOrEqual(3.85);
        }
      }
    expect(generateBoard(187)).toEqual(generateBoard(187));
    expect(generateBoard(187)).not.toEqual(generateBoard(188));
  }, 30000);
});
it('rotates the classic spiral around a skipped desert and preserves equal start pairs', () => {
  const ring = [0, 3, 7, 12, 16, 17, 18, 15, 11, 6, 2, 1],
    inside = [4, 8, 13, 14, 10, 5],
    numbers = [5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11];
  const rotations = new Set<number>();
  for (let seed = 0; seed < 128; seed++) {
    const b = generateBoard(seed, 4, 'spiral'),
      pairs = balancedOpenings(b, 4)!;
    const rot = Array.from({ length: 6 }, (_, r) => r).find((r) =>
      [...ring.slice(r * 2), ...ring.slice(0, r * 2), ...inside.slice(r), ...inside.slice(0, r), 9]
        .map((t) => b.tiles[t].number)
        .filter(Boolean)
        .every((n, i) => n === numbers[i]),
    );
    expect(rot).toBeDefined();
    rotations.add(rot!);
    expect(new Set(pairs.map(([a, c]) => yieldAt(b, a) + yieldAt(b, c))).size).toBe(1);
  }
  expect(rotations.size).toBe(6);
});
describe('table rules', () => {
  it('identifies each throw consistently for players, spectators and replay even with identical faces', () => {
    const g = game();
    g.phase = 'roll';
    g.settings.balanced = false;
    const saved = structuredClone(g);
    expect(view(saved, 0).lastRoll).toBeNull();
    for (const state of [g, saved]) {
      apply(state, 0, { type: 'roll' }, () => 0.18, 12300);
      apply(state, 0, { type: 'end' }, () => 0, 12400);
      expect(view(state, 1).lastRoll).toEqual({ id: 1, at: 12300 });
      apply(state, 1, { type: 'roll' }, () => 0.18, 13700);
      for (const seat of [0, 1, -1]) {
        expect(view(state, seat).dice).toEqual([2, 2]);
        expect(view(state, seat).lastRoll).toEqual({ id: 2, at: 13700 });
      }
    }
  });
  it('honors snake order, distance and second-settlement income', () => {
    const g = game(),
      order = [];
    while (g.phase.startsWith('setup')) {
      const i = g.active,
        cmd = botMove(g, i);
      const before = g.resourceEvents?.length ?? 0;
      const grantsIncome = g.phase === 'setupSettlement' && g.setup >= g.players.length;
      if (g.phase === 'setupSettlement') order.push(i);
      apply(g, i, cmd);
      if (grantsIncome && cmd.type === 'build') {
        expect(g.resourceEvents?.at(-1)?.moves).toEqual(
          g.board.vertices[cmd.at].tiles
            .filter((t) => g.board.tiles[t].terrain !== 'desert')
            .map((t) => ({ from: { hex: t }, to: i, kind: g.board.tiles[t].terrain, count: 1 })),
        );
      } else expect(g.resourceEvents?.length ?? 0).toBe(before);
    }
    expect(order).toEqual([0, 1, 2, 3, 3, 2, 1, 0]);
    expect(g.phase).toBe('roll');
    expect(g.active).toBe(0);
    g.players.forEach((p, i) => {
      expect(points(g, i)).toBe(2);
      expect(total(p.cards)).toBeGreaterThan(0);
    });
  });
  it('resolves a scarce bank simultaneously per resource', () => {
    const g = game(),
      t = g.board.tiles.find((t) => t.terrain === 'ore')!;
    const moves: ResourceMove[] = [];
    g.bank.ore = 1;
    g.buildings[t.vertices[0]] = { owner: 0, city: true };
    payout(g, t.number, moves);
    expect(moves).toEqual([
      { from: { hex: g.board.tiles.indexOf(t) }, to: 0, kind: 'ore', count: 1 },
    ]);
    expect(g.players[0].cards.ore).toBe(1);
    g.bank.ore = 1;
    g.buildings[t.vertices[2]] = { owner: 1, city: false };
    moves.length = 0;
    payout(g, t.number, moves);
    expect(moves).toEqual([]);
    expect(g.bank.ore).toBe(1);
    expect(g.players[1].cards.ore).toBe(0);
  });
  it('records only paid movements and groups private discards into one anonymous stack', () => {
    const g = game();
    g.phase = 'action';
    g.players[0].cards = hand(5);
    apply(g, 0, { type: 'bank', give: 'wood', get: 'grain' }, () => 0, 1000);
    expect(view(g, -1).resourceEvents[0].moves).toEqual([
      { from: 0, to: 'bank', kind: 'wood', count: 4 },
      { from: 'bank', to: 0, kind: 'grain', count: 1 },
    ]);
    g.phase = 'discard';
    g.owed[0] = 3;
    apply(g, 0, { type: 'discard', cards: { ...hand(), brick: 2, ore: 1 } }, () => 0, 1100);
    expect(view(g, 0).resourceEvents[1].moves).toHaveLength(2);
    for (const seat of [1, -1])
      expect(view(g, seat).resourceEvents[1].moves).toEqual([
        { from: 0, to: 'bank', kind: null, count: 3 },
      ]);
    g.phase = 'steal';
    g.buildings[g.board.tiles[g.robber].vertices[0]] = { owner: 1, city: false };
    g.players[1].cards.wool = 1;
    apply(g, 0, { type: 'steal', player: 1 }, () => 0, 1200);
    for (const seat of [0, 1, 2, -1]) {
      expect(view(g, seat).resourceEvents[2].moves).toEqual([
        { from: 1, to: 0, kind: seat === 0 || seat === 1 ? 'wool' : null, count: 1 },
      ]);
    }
    g.phase = 'action';
    apply(g, 0, { type: 'buy' }, () => 0, 10000);
    const events = view(g, -1).resourceEvents;
    expect(events.map((e) => e.id)).toEqual([4]);
    expect(events[0].moves.map((m) => m.kind)).toEqual(['wool', 'grain', 'ore']);
  });
  it('counts cycles once and stops at opposing settlements', () => {
    const g = game();
    const ring = g.board.tiles[9].vertices;
    for (let i = 0; i < 6; i++)
      g.roads[
        g.board.vertices[ring[i]].edges.find((e) =>
          [g.board.edges[e].a, g.board.edges[e].b].includes(ring[(i + 1) % 6]),
        )!
      ] = 0;
    expect(routeLength(g, 0)).toBe(6);
    g.buildings[ring[0]] = { owner: 1, city: false };
    g.buildings[ring[3]] = { owner: 2, city: false };
    expect(routeLength(g, 0)).toBe(3);
  });
  it('conceals private information and immediately scores a freshly bought winning point', () => {
    const g = game();
    g.phase = 'action';
    g.settings.target = 3;
    g.buildings[0] = { owner: 0, city: true };
    g.players[0].cards = hand(2);
    g.deck = ['point'];
    expect(view(g, 1)).not.toHaveProperty('diceBag');
    apply(g, 0, { type: 'buy' });
    expect(g.winner).toBe(0);
    expect(view(g, 1).dev).toEqual([]);
  });
  it('records development card income from its actual owners and the bank', () => {
    const g = game();
    g.phase = 'action';
    g.players[0].dev = ['plenty', 'monopoly'];
    apply(g, 0, { type: 'play', card: 'plenty', pick: ['wood', 'wood'] });
    expect(view(g, 0).resourceEvents.at(-1)?.moves).toEqual([
      { from: 'bank', to: 0, kind: 'wood', count: 2 },
    ]);
    g.used = false;
    g.players[1].cards.grain = 2;
    g.players[3].cards.grain = 3;
    apply(g, 0, { type: 'play', card: 'monopoly', pick: ['grain'] });
    expect(view(g, -1).resourceEvents.at(-1)?.moves).toEqual([
      { from: 1, to: 0, kind: 'grain', count: 2 },
      { from: 3, to: 0, kind: 'grain', count: 3 },
    ]);
  });
  it('accepts one trade, and prevents a second settlement of the same deal', () => {
    const g = game();
    g.phase = 'action';
    g.players[0].cards.wood = 1;
    g.players[1].cards.grain = 1;
    apply(g, 0, { type: 'offer', give: { ...hand(), wood: 1 }, want: { ...hand(), grain: 1 } });
    apply(g, 1, { type: 'respond', offer: 1, accept: true });
    expect(view(g, -1).resourceEvents).toEqual([]);
    apply(g, 0, { type: 'deal', offer: 1, with: 1 });
    expect(g.players[1].cards.wood).toBe(1);
    expect(view(g, -1).resourceEvents[0].moves).toEqual([
      { from: 0, to: 1, kind: 'wood', count: 1 },
      { from: 1, to: 0, kind: 'grain', count: 1 },
    ]);
    expect(() => apply(g, 0, { type: 'deal', offer: 1, with: 1 })).toThrow();
  });
  it('can play a development card purchased in special build on the following normal turn', () => {
    const g = game(6);
    g.phase = 'action';
    g.players[1].cards = hand(2);
    g.deck = ['knight'];
    apply(g, 1, { type: 'requestBuild' });
    apply(g, 0, { type: 'end' });
    expect(g.phase).toBe('special');
    apply(g, 1, { type: 'buy' });
    apply(g, 1, { type: 'end' });
    expect(g.active).toBe(1);
    expect(g.phase).toBe('roll');
    apply(g, 1, { type: 'play', card: 'knight', pick: [] });
    expect(g.phase).toBe('robber');
  });
  it('finishes full automated games while conserving all bank resources', () => {
    for (const n of [2, 3, 4, 5, 6, 7, 8]) {
      const g = game(n, 177 + n),
        random = randomFrom(177 + n);
      for (let step = 0; step < 6500 && g.phase !== 'won'; step++) {
        const i = g.phase === 'discard' ? g.owed.findIndex(Boolean) : g.active;
        apply(g, i, botMove(g, i), random);
      }
      expect(g.phase, 'table of ' + n).toBe('won');
      for (const r of resources)
        expect(g.bank[r] + g.players.reduce((sum, p) => sum + p.cards[r], 0)).toBe(
          n <= 4 ? 19 : n <= 6 ? 24 : 29,
        );
      expect(points(g, g.winner, true)).toBeGreaterThanOrEqual(g.settings.target);
      expect(sites(g, g.winner, 'road')).toEqual([]);
    }
  }, 30000);
});
