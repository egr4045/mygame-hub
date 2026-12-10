import { describe, expect, it } from 'vitest';
import { courses } from '../server/lessons';
import { chapter, previewChoice } from '../server/training';
import { berlin } from '../server/berlin';
import { cardName } from '../src/cardsRu';

describe('учебные кампании', () => {
  it('пробный ход показывает досрочное поражение и сохраняет учебную позицию', async () => {
    const lesson = courses.classic.findIndex((l) => l.title === 'Космос и карты войны');
    expect(await previewChoice('classic', lesson, 1, 'Event')).toContain('Победа США. ДЕФКОН');
    expect(await previewChoice('classic', lesson, 1, 'unavailable')).toBeNull();
    expect((await chapter('classic', lesson)).pages[1]!.room.game!.winner).toBeNull();

    const { pages } = await chapter('berlin', 5);
    const dangerous = pages.find(
      (p) =>
        p.target?.key === 'ops' &&
        Number(p.room.game!.tracks.find(([name]) => name === 'Напряжённость')?.[1].split(' ')[0]) >=
          3,
    );
    expect(dangerous).toBeDefined();
    expect(await previewChoice('berlin', 5, dangerous!.step, 'pressure')).toContain(
      'Победа СССР. Напряжённость',
    );
    expect(pages.at(-1)?.room.game?.winner?.side).toBe('Us');
  });
  for (const mode of ['classic', 'berlin'] as const) {
    it(
      'каждое действие допустимо, итоговая позиция выиграна · ' + mode,
      async () => {
        for (let i = 0; i < courses[mode].length; i++) {
          const { pages, history } = await chapter(mode, i);
          for (const p of pages) {
            const v = p.room.game!;
            if (p.target) expect(v.actions).toContainEqual(p.target);
            const display = [
              ...v.log,
              ...v.notes,
              ...v.actions.map((a) => a.label),
              ...v.tracks.flat(),
              ...v.hand.map(cardName),
            ].join('\n');
            expect(
              display.replace(/KAL|II/g, ''),
              'Текст за столом ' + mode + '/' + i + '/' + p.step,
            ).not.toMatch(/[a-z]/i);
          }
          const end = pages.at(-1)!;
          expect(end.target).toBeNull();
          if (mode === 'berlin')
            expect(berlin('1', history, 'Ussr').views.Us).toEqual(end.room.game);
          if (i === courses[mode].length - 1) expect(end.room.game?.winner?.side).toBe(end.room.me);
        }
      },
      60000,
    );
  }
});
