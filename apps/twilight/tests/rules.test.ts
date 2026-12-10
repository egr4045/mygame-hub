import { describe, expect, it } from 'vitest';
import { berlin } from '../server/berlin';
import { classic } from '../server/classic';
import { places } from '../src/atlas';
import { cardName } from '../src/cardsRu';
import { type Side, type Step } from '../src/types';

const seed = 'a43bc3336';
describe('Deluxe', () => {
  it('uses the Deluxe setup, all map points and one translated entry per card', async () => {
    const { views } = await classic(seed, [], null);
    expect(views.Ussr.board).toHaveLength(84);
    expect(views.Ussr.board.every((c) => places.has(c.name))).toBe(true);
    expect(views.Ussr.hand).toHaveLength(9); // eight dealt plus China
    expect(views.Us.hand).toHaveLength(8);
    expect(views.Us.actions).toEqual([]);
    expect(views.Ussr.hand.filter((c) => views.Us.hand.some((t) => t.id === c.id))).toHaveLength(0);
    expect(views.Ussr.actions.some((a) => a.country === 'France')).toBe(false);
    for (let id = 1; id <= 110; id++)
      expect(cardName({ id, name: '', text: '', ops: 1, side: 'Neutral' })).toBeTruthy();
  });
  it('keeps the first headline secret and resumes at the same decision', async () => {
    const moves: Step[] = [];
    let p = await classic(seed, moves, null);
    for (const [side, target, total] of [
      ['Ussr', 'Poland', 6],
      ['Us', 'France', 7],
    ] as const) {
      for (let i = 0; i < total; i++) {
        const key = p.views[side].actions.find((a) => a.country === target)!.key;
        moves.push({ side, key });
        p = await classic(seed, moves, null);
      }
      moves.push({ side, key: 'Confirm' });
      p = await classic(seed, moves, null);
    }
    expect(p.views.Ussr.phase).toBe('Заголовки');
    const selected = p.views.Ussr.actions[0]!;
    const secret = p.views.Ussr.hand.find((c) => c.id === selected.card)!;
    moves.push({ side: 'Ussr', key: selected.key });
    const second = await classic(seed, moves, null);
    expect(second.views.Us.decider).toBe('Us');
    expect(JSON.stringify(second.views.Us)).not.toContain(secret.name);
    expect(second.views.Us).toEqual((await classic(seed, moves, null)).views.Us);
    moves.push({ side: 'Us', key: second.views.Us.actions[0]!.key });
    const revealed = await classic(seed, moves, null);
    expect(revealed.views.Us.log.join(' ')).toContain(secret.name);
  });
  it('records bot moves for deterministic resumption and rejects illegal commands', async () => {
    const p = await classic(seed, [], 'Ussr');
    expect(p.added.length).toBeGreaterThan(0);
    expect((await classic(seed, p.added, null)).views.Us).toEqual(p.views.Us);
    await expect(classic(seed, [{ side: 'Us', key: 'Pass' }], null)).rejects.toThrow();
  });
});
describe('Berlin', () => {
  it('resolves the opponent event on operations and retains private hands', () => {
    let p = berlin(seed, [], null);
    const me = p.views.Ussr;
    const card = me.hand.find((c) => c.side === 'Us')!;
    expect(card).toBeDefined();
    p = berlin(
      seed,
      [
        { side: 'Ussr', key: 'card/' + card.id },
        { side: 'Ussr', key: 'ops' },
      ],
      null,
    );
    expect(
      p.views.Us.log.some((line) => line.includes(card.name) && line.includes(card.text)),
    ).toBe(true);
    expect(p.views.Us.hand.every((c) => !p.views.Ussr.hand.some((h) => h.id === c.id))).toBe(true);
  });
  it('reaches final scoring after 24 cards and resumes from every action', () => {
    for (let i = 1; i <= 5; i++) {
      const moves: Step[] = [];
      let p = berlin(i.toString(16), moves, null);
      let cardsPlayed = 0;
      while (!p.views.Us.winner && moves.length < 500) {
        const side: Side = p.views.Us.decider;
        const view = p.views[side];
        const choice = !view.inPlay
          ? view.actions[cardsPlayed % view.actions.length]!
          : (view.actions.find((a) => a.key === 'ops') ?? view.actions[0]!);
        if (choice.card) cardsPlayed++;
        moves.push({ side, key: choice.key });
        p = berlin(i.toString(16), moves, null);
      }
      expect(cardsPlayed).toBe(24);
      expect(p.views.Us.winner?.reason).toBe('BerlinScoring');
      expect(p.views.Us.turn).toBe(6);
      expect(p.views.Ussr.actions).toEqual([]);
      expect(p.views.Us.actions).toEqual([]);
    }
  });
  it('makes the player who reaches maximum tension lose', () => {
    const moves: Step[] = [];
    let p = berlin(seed, moves, null);
    let last: Side = 'Ussr';
    while (!p.views.Us.winner && moves.length < 30) {
      last = p.views.Us.decider;
      const v = p.views[last];
      moves.push({ side: last, key: v.inPlay ? 'pressure' : v.actions[0]!.key });
      p = berlin(seed, moves, null);
    }
    expect(p.views.Us.winner?.reason).toBe('Escalation');
    expect(p.views.Us.winner?.side).not.toBe(last);
  });
});
