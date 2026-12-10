import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Choice, Mode, Step, View } from '../src/types';
import { faction, other, reasons } from '../src/types';
import type { LessonPage } from '../src/lessonTypes';
import { placeName } from '../src/atlas';
import { cardName } from '../src/cardsRu';
import { courses } from './lessons';
import { berlin } from './berlin';
import { classic } from './classic';

export function findTarget(view: View, token: string): Choice | undefined {
  if (token.startsWith('#')) return view.actions.find((a) => a.card === Number(token.slice(1)));
  if (token.startsWith('+') || token.startsWith('~') || token.startsWith('-')) {
    const verb = token[0] === '+' ? /^(Place|place\/)/ : token[0] === '-' ? /^Unplace/ : /^Roll/;
    return view.actions.find((a) => a.country === token.slice(1) && verb.test(a.key));
  }
  return view.actions.find((a) => a.key === token);
}
interface Chapter {
  pages: LessonPage[];
  history: Step[];
  offsets: number[];
}
const cache = new Map<string, Promise<Chapter>>();
export function chapter(mode: Mode, index: number): Promise<Chapter> {
  const id = mode + '/' + index;
  const existing = cache.get(id);
  if (existing) return existing;
  const next = build(mode, index).catch((error: unknown) => {
    cache.delete(id);
    throw error;
  });
  cache.set(id, next);
  return next;
}
async function build(mode: Mode, index: number): Promise<Chapter> {
  const id = mode + '/' + index;
  const course = courses[mode],
    lesson = course[index]!;
  const side = lesson.side ?? 'Ussr';
  const history: Step[] = lesson.continued
    ? [...(await chapter(mode, index - 1)).history]
    : [...(lesson.startMoves ?? [])];
  const prompts = lesson.exercises.flatMap((ex) => ex.moves.map((token) => ({ ...ex, token })));
  const pages: LessonPage[] = [];
  const offsets: number[] = [];
  for (let step = 0; step <= prompts.length; step++) {
    const result =
      mode === 'berlin'
        ? berlin('1', history, other(side))
        : await classic('1', history, other(side), lesson.scenario);
    history.push(...result.added);
    offsets.push(history.length);
    const game = result.views[side];
    const cue = prompts[step];
    const target = cue ? findTarget(game, cue.token) : undefined;
    if (cue && !target)
      throw new Error(
        `${id} шаг ${step + 1}: ${cue.token}. Доступно: ${game.actions.map((a) => [a.key, a.country]).join(' ')}`,
      );
    if (
      !cue &&
      lesson.victory &&
      (game.winner?.side !== side || game.winner.reason !== lesson.victory)
    )
      throw new Error(
        `${id}: ожидается победа ${side} / ${lesson.victory}, получено ${JSON.stringify(game.winner)}`,
      );
    const previous = pages.at(-1)?.room.game;
    pages.push({
      outcome: previous ? changeSummary(previous, game) : null,
      chapters: course.map((c) => c.title),
      chapter: index,
      step,
      steps: prompts.length,
      title: cue?.title ?? lesson.title,
      explanation: cue?.why ?? lesson.result,
      target: target ?? null,
      room: {
        me: side,
        mode,
        code: 'training',
        revision: step,
        seats: { Us: 'США', Ussr: 'СССР' },
        game,
      },
    });
    if (target) history.push({ side, key: target.key });
  }
  return { pages, history, offsets };
}
export async function previewChoice(
  mode: Mode,
  index: number,
  step: number,
  key: string,
): Promise<string | null> {
  const { pages, history, offsets } = await chapter(mode, index);
  const page = pages[step];
  const before = page?.room.game;
  const choice = before?.actions.find((a) => a.key === key);
  if (!page?.target || !before || !choice) return null;
  const side = page.room.me;
  const moves = [...history.slice(0, offsets[step]), { side, key }];
  const result =
    mode === 'berlin'
      ? berlin('1', moves, null)
      : await classic('1', moves, null, courses[mode][index]?.scenario);
  const after = result.views[side];
  return changeSummary(before, after) ?? after.notes.at(-1) ?? after.phase;
}
function changeSummary(before: View, after: View): string | null {
  if (after.winner) {
    const who = after.winner.side ? 'Победа ' + faction[after.winner.side] : 'Ничья';
    return who + '. ' + (reasons[after.winner.reason] ?? 'Партия завершена') + '.';
  }
  const changes: string[] = [];
  if (before.vp !== after.vp) {
    const score = (vp: number) =>
      vp === 0 ? 'равновесие' : Math.abs(vp) + ' в пользу ' + (vp > 0 ? 'США' : 'СССР');
    changes.push('Счёт: ' + score(before.vp) + ' → ' + score(after.vp));
  }
  for (const [label, value] of after.tracks) {
    const prior = before.tracks.find(([name]) => name === label);
    if (prior && prior[1] !== value) changes.push(label + ': ' + prior[1] + ' → ' + value);
  }
  for (const country of after.board) {
    const prev = before.board.find((c) => c.name === country.name);
    if (!prev) continue;
    if (prev.us !== country.us)
      changes.push(placeName(country.name) + ', влияние США: ' + prev.us + ' → ' + country.us);
    if (prev.ussr !== country.ussr)
      changes.push(placeName(country.name) + ', влияние СССР: ' + prev.ussr + ' → ' + country.ussr);
  }
  if (after.inPlay && before.inPlay?.id !== after.inPlay.id)
    changes.push('Выбрана карта «' + cardName(after.inPlay) + '»');
  if (changes.length) return changes.slice(0, 4).join('. ') + '.';
  const last = after.log.at(-1);
  return last && last !== before.log.at(-1) ? last : null;
}
export function trainingApi(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const [path = '', search] = (req.url ?? '').split('?');
  if (!path.startsWith('/api/training/')) return next();
  const match = /^\/api\/training\/(classic|berlin)\/(\d{1,2})\/(\d{1,2})$/.exec(path);
  const send = (status: number, data: unknown) => {
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    });
    res.end(JSON.stringify(data));
  };
  if (req.method !== 'GET' || !match) return send(404, { error: 'Шаг обучения не найден.' });
  const mode = match[1] as Mode,
    index = Number(match[2]),
    step = Number(match[3]);
  if (!courses[mode][index]) return send(404, { error: 'Глава не найдена.' });
  void chapter(mode, index)
    .then(async ({ pages }) => {
      const key = new URLSearchParams(search).get('choice');
      if (key !== null) {
        const effect = await previewChoice(mode, index, step, key);
        return send(
          effect === null ? 400 : 200,
          effect === null ? { error: 'Такой ход здесь недоступен.' } : { effect },
        );
      }
      const page = pages[step];
      send(page ? 200 : 404, page ?? { error: 'Шаг не найден.' });
    })
    .catch((e: unknown) => {
      console.error('[обучение]', e);
      send(500, { error: 'Не удалось загрузить учебную позицию.' });
    });
}
