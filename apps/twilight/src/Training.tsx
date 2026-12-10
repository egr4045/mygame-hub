import { useEffect, useRef, useState } from 'react';
import { Table } from './Table';
import { CardReference } from './CardReference';
import { placeName } from './atlas';
import { cardName } from './cardsRu';
import { faction, type Choice, type Mode, type View } from './types';
import type { LessonPage } from './lessonTypes';

interface Progress {
  chapter: number;
  step: number;
  started: boolean;
}
const start: Progress = { chapter: 0, step: 0, started: false };
const storageKey = (mode: Mode, account: string) => 'twilight.course.v1.' + account + '.' + mode;
export function readCourse(mode: Mode, account: string): Progress {
  try {
    const saved = JSON.parse(
      localStorage.getItem(storageKey(mode, account)) ?? 'null',
    ) as Progress | null;
    if (saved && [saved.chapter, saved.step].every((n) => Number.isInteger(n) && n >= 0 && n < 100))
      return saved;
  } catch {
    /* A fresh profile can always start the course. */
  }
  return start;
}
function actionName(a: Choice, view: View) {
  const card = view.hand.find((c) => c.id === a.card);
  if (card) return a.label + ' · ' + cardName(card);
  return a.country ? a.label + ' · ' + placeName(a.country) : a.label;
}
export function Training({
  mode,
  account,
  exit,
}: {
  mode: Mode;
  account: string;
  exit: () => void;
}) {
  const [pos, setPos] = useState(() => readCourse(mode, account));
  const [page, setPage] = useState<LessonPage | null>(null);
  const [failure, setFailure] = useState('');
  const [retry, setRetry] = useState(0);
  const [hint, setHint] = useState('');
  const preview = useRef<AbortController | null>(null);
  useEffect(() => () => preview.current?.abort(), []);
  const focus = useRef<HTMLHeadingElement>(null);
  const coach = useRef<HTMLElement>(null);
  const loading = !page || page.chapter !== pos.chapter || page.step !== pos.step;
  useEffect(() => {
    const abort = new AbortController();
    setFailure('');
    fetch(import.meta.env.BASE_URL + 'api/training/' + [mode, pos.chapter, pos.step].join('/'), {
      signal: abort.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        return (await r.json()) as LessonPage;
      })
      .then((p) => {
        if (abort.signal.aborted) return;
        setPage(p);
        try {
          localStorage.setItem(
            storageKey(mode, account),
            JSON.stringify({ chapter: p.chapter, step: p.step, started: true }),
          );
        } catch {
          /* Session-only progress. */
        }
      })
      .catch(() => {
        if (!abort.signal.aborted)
          setFailure('Не удалось открыть этот шаг. Проверьте соединение и попробуйте ещё раз.');
      });
    return () => abort.abort();
  }, [mode, account, pos.chapter, pos.step, retry]);
  useEffect(() => {
    if (!page) return;
    focus.current?.focus({ preventScroll: true });
    if (coach.current && coach.current.getBoundingClientRect().top < 0)
      coach.current.scrollIntoView({ block: 'start' });
  }, [page]);
  function go(chapter: number, step = 0) {
    preview.current?.abort();
    setHint('');
    setPos({ chapter, step, started: true });
  }
  function play(key: string) {
    if (!page || loading || !page.target) return;
    if (key !== page.target.key) {
      preview.current?.abort();
      const abort = new AbortController();
      preview.current = abort;
      const instruction =
        'Чтобы продолжить урок, выберите «' + actionName(page.target, page.room.game!) + '».';
      setHint('Проверяем этот вариант… ' + instruction);
      fetch(
        import.meta.env.BASE_URL +
          'api/training/' +
          [mode, page.chapter, page.step].join('/') +
          '?choice=' +
          encodeURIComponent(key),
        { signal: abort.signal },
      )
        .then(async (r) => {
          if (!r.ok) throw Error();
          return (await r.json()) as { effect: string };
        })
        .then(({ effect }) => {
          if (!abort.signal.aborted)
            setHint('Результат пробного хода: ' + effect + ' ' + instruction);
        })
        .catch(() => {
          if (!abort.signal.aborted) setHint('Не удалось проверить этот вариант. ' + instruction);
        });
      return;
    }
    go(page.chapter, page.step + 1);
  }
  if (failure)
    return (
      <section className="lessonCoach" role="alert">
        <p>{failure}</p>
        <button onClick={() => setRetry(retry + 1)}>Повторить загрузку</button>{' '}
        <button onClick={() => go(0)}>Открыть начало курса</button>
      </section>
    );
  if (!page) return <p role="status">Расставляем учебную позицию…</p>;
  const v = page.room.game!,
    target = page.target;
  const lastChapter = page.chapter === page.chapters.length - 1;
  const done = !target && lastChapter;
  const options = target
    ? [
        target,
        ...v.actions
          .filter(
            (a) =>
              a.key !== target.key &&
              !!a.country === !!target.country &&
              !!a.card === !!target.card,
          )
          .slice(0, 2),
      ]
    : [];
  // Keep the choices in table order so the answer isn't always the first button.
  const order = (choice: Choice) => v.actions.findIndex((a) => a.key === choice.key);
  options.sort((a, b) => order(a) - order(b));
  const lastLine = page.outcome ?? v.log.at(-1);
  return (
    <div className="training">
      <section
        className="lessonCoach"
        ref={coach}
        aria-labelledby="lesson-title"
        aria-busy={loading}
      >
        <div className="courseNav">
          <span>
            Обучение · {mode === 'classic' ? 'Классическая кампания' : 'Берлинский кризис'}
          </span>
          <label>
            Глава{' '}
            <select
              aria-label="Выбрать главу"
              disabled={loading}
              value={page.chapter}
              onChange={(e) => go(Number(e.target.value))}
            >
              {page.chapters.map((title, i) => (
                <option key={title} value={i}>
                  {i + 1}. {title}
                </option>
              ))}
            </select>
          </label>
        </div>
        <progress value={page.step} max={page.steps} aria-label="Прогресс главы" />
        <div className="coachGrid">
          <div>
            <small>
              {done
                ? 'Курс пройден'
                : target
                  ? 'Шаг ' + (page.step + 1) + ' из ' + page.steps
                  : 'Глава пройдена'}{' '}
              · Вы играете за {faction[page.room.me]}
            </small>
            <h2 id="lesson-title" ref={focus} tabIndex={-1}>
              {done ? 'Вы выиграли учебный сценарий' : page.title}
            </h2>
            <p>{page.explanation}</p>
            {target && (
              <p className="assignment">
                Сейчас · <strong>{actionName(target, v)}</strong>
              </p>
            )}
            {hint && (
              <p role="status" className="lessonHint">
                {hint}
              </p>
            )}
          </div>
          <div className="lessonChoices" aria-label="Учебные действия">
            {options.map((a) => (
              <button
                key={a.key}
                className={a.key === target?.key ? 'guidedAction' : ''}
                disabled={loading}
                onClick={() => play(a.key)}
              >
                {actionName(a, v)}
              </button>
            ))}
            {!target && (
              <button
                className="primary"
                disabled={loading}
                onClick={() => (done ? exit() : go(page.chapter + 1))}
              >
                {done ? 'К самостоятельной партии' : 'Следующая глава →'}
              </button>
            )}
          </div>
        </div>
        <div className="courseBar">
          <button
            className="plain"
            disabled={loading || page.step === 0}
            onClick={() => go(page.chapter, page.step - 1)}
          >
            ← Назад на шаг
          </button>
          <button
            className="plain"
            disabled={loading || page.step === 0}
            onClick={() => go(page.chapter)}
          >
            Повторить главу
          </button>
          {done && (
            <button className="plain" onClick={() => go(0)}>
              Пройти сначала
            </button>
          )}
        </div>
        {lastLine && (
          <div className="lessonLog">
            <b>{page.outcome ? 'С прошлого шага' : 'За столом'}</b> {lastLine}
          </div>
        )}
      </section>
      {mode === 'classic' && <CardReference />}
      <Table
        key={mode + '/' + page.chapter}
        room={page.room}
        guide={target}
        busy={loading || !target}
        move={play}
      />
    </div>
  );
}
