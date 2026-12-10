import { it, expect } from 'vitest';
import { createGame, apply, view, rushContext } from '../src/game';
import { botMove } from '../src/bot';
import { defaults } from '../src/commands';
import { hand, randomFrom } from '../src/board';
function fixture() {
  const rng = randomFrom(334);
  const g = createGame(
    Array.from({ length: 4 }, (_, i) => ({ id: String(i), name: 'P' + i, bot: true, color: i })),
    defaults(234, 4, 'rush'),
    rng,
  );
  while (g.phase.startsWith('setup')) apply(g, g.active, botMove(g, g.active), rng);
  return g;
}
it('allows simultaneous construction, unanimous early rolls and freezes everyone during discards', () => {
  const g = fixture();
  for (const p of g.players) p.cards = hand(4);
  for (let i = 0; i < 4; i++) {
    expect(view(g, i).active).toBe(i);
    apply(g, i, { type: 'vote' });
  }
  apply(
    g,
    0,
    { type: 'rushRoll' },
    (() => {
      const rolls = [0, 0.99];
      return () => rolls.shift() ?? 0;
    })(),
    0,
  );
  expect(g.phase).toBe('discard');
  expect(() => apply(g, 1, { type: 'buy' })).toThrow();
  for (let i = 0; i < 4; i++) apply(g, i, botMove(g, i));
  const owner = g.rush!.pending.findIndex((p) => p === 'robber');
  expect(owner).toBe(0);
  g.players[1].cards = hand(3);
  const count = g.deck.length;
  apply(g, 1, { type: 'buy' });
  expect(g.deck).toHaveLength(count - 1);
  apply(g, owner, botMove(rushContext(g, owner), owner));
  if (g.rush!.pending[owner] === 'steal') apply(g, owner, botMove(rushContext(g, owner), owner));
  expect(g.rush!.nextRobber).toBe(1);
  expect(g.rush!.pending.every((p) => !p)).toBe(true);
});
it('preserves both resource movements when different Rush players act at the same instant', () => {
  const g = fixture(),
    now = Date.now();
  for (const seat of [1, 2]) {
    g.players[seat].cards = hand(5);
    apply(g, seat, { type: 'buy' }, () => 0, now);
  }
  const pair = view(g, -1).resourceEvents.slice(-2);
  expect(pair[1].id).toBe(pair[0].id + 1);
  expect(pair.map((e) => e.moves[0].from)).toEqual([1, 2]);
});
it('finishes a Rush match with simultaneous players', () => {
  const g = fixture(),
    rng = randomFrom(925);
  for (let t = 0; t < 5000 && g.phase !== 'won'; t++) {
    const now = 10000000000000 + t * 9000;
    if (g.phase === 'discard') {
      const i = g.owed.findIndex(Boolean);
      apply(g, i, botMove(g, i), rng, now);
      continue;
    }
    const i = g.rush!.pending.findIndex((p) => p === 'robber' || p === 'steal');
    if (i >= 0) {
      apply(g, i, botMove(rushContext(g, i), i), rng, now);
      continue;
    }
    if (t % 7 === 0) {
      apply(g, 0, { type: 'rushRoll' }, rng, now);
      continue;
    }
    const id = t % 4,
      c = botMove(rushContext(g, id), id);
    if (c.type !== 'end') apply(g, id, c, rng, now);
  }
  expect(g.phase).toBe('won');
});
