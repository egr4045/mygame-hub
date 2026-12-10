import { randomBytes, randomInt, randomUUID, createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createAuthCore } from '@mygame/auth-core';
import { z } from 'zod';
import { commandSchema, settingsSchema, type Settings, type Command } from '../src/commands';
import {
  apply,
  createGame,
  ensure,
  view,
  canPay,
  rushContext,
  type Game,
  type Seat,
} from '../src/game';
import { randomFrom } from '../src/board';
import { botMove } from '../src/bot';
const people = ['Мира', 'Лев', 'Ива', 'Тим', 'Ася', 'Ник', 'Марк', 'Ева'];
export interface Lobby {
  code: string;
  owner: string;
  settings: Settings;
  seats: Seat[];
  ready: string[];
}
interface Event {
  actor: number;
  command: Command;
  seed: number;
  now: number;
}
interface Room extends Lobby {
  rushFence?: number;
  lastMove?: Record<number, number>;
  game: Game | null;
  revision: number;
  startSeed: number;
  started: number;
  events: Event[];
  nextBot: number;
}
interface Identity {
  id: string;
  name: string;
}
const codePattern = /^[A-HJ-NP-Z2-9]{6}$/;
const roomAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('join') }),
  z.object({ type: z.literal('ready') }),
  z.object({ type: z.literal('start') }),
  z.object({ type: z.literal('again') }),
  z.object({ type: z.literal('leave') }),
  z.object({ type: z.literal('bot') }),
  z.object({ type: z.literal('remove'), id: z.string() }),
  z.object({ type: z.literal('color'), color: z.number().int().min(0).max(7) }),
  z.object({ type: z.literal('move'), command: commandSchema }),
]);
export type RoomAction = z.infer<typeof roomAction>;
function newSeat(r: Lobby, user: Identity, bot = false) {
  const color = Array.from({ length: 8 }, (_, i) => i).find((i) =>
    r.seats.every((s) => s.color !== i),
  )!;
  return { ...user, bot, color };
}
function addBot(r: Room) {
  ensure(r.seats.length < r.settings.seats, 'Стол заполнен.');
  const name = people.find((n) => !r.seats.some((s) => s.bot && s.name === n))!;
  r.seats.push(newSeat(r, { id: 'bot-' + randomUUID(), name }, true));
}
function begin(r: Room, now: number) {
  ensure(r.seats.length === r.settings.seats, 'Заполните свободные места.');
  r.startSeed = randomInt(2 ** 32);
  r.started = now;
  r.events = [];
  r.game = createGame(r.seats, r.settings, randomFrom(r.startSeed), now);
  r.nextBot = now + 650;
}
function move(r: Room, actor: number, command: Command, now: number) {
  const game = r.game!,
    before = game.phase,
    round = game.round,
    simultaneous = !!game.rush;
  const seed = randomInt(2 ** 32);
  apply(game, actor, command, randomFrom(seed), now);
  if (game.rush) {
    if (!simultaneous || before !== game.phase || round !== game.round)
      r.rushFence = r.revision + 1;
    (r.lastMove ??= {})[actor] = r.revision + 1;
  }
  r.events.push({ actor, command, seed, now });
  r.nextBot = now + 600;
}
function advance(r: Room, now: number) {
  const g = r.game;
  if (!g || g.phase === 'won') return false;
  if (
    now < r.nextBot &&
    !(
      g.rush &&
      g.phase === 'action' &&
      now >= g.rush.nextRoll &&
      !g.rush.pending.some((p) => p === 'robber' || p === 'steal')
    )
  )
    return false;
  if (g.rush) {
    const rush = g.rush,
      n = g.players.length,
      rob = rush.pending.findIndex((p) => p === 'robber' || p === 'steal');
    if (g.phase === 'discard') {
      const i = g.owed.findIndex((v, i) => v > 0 && (g.players[i].bot || now >= rush.forcedUntil));
      if (i < 0) return false;
      move(r, i, botMove(g, i), now);
      return true;
    }
    if (rob < 0 && (now >= rush.nextRoll || rush.votes.length === n)) {
      move(r, 0, { type: 'rushRoll' }, now);
      return true;
    }
    for (let k = 0; k < n; k++) {
      const i = (rush.botCursor + k) % n;
      if (!g.players[i].bot && !(rob === i && now >= rush.forcedUntil)) continue;
      const local = rushContext(g, i);
      const c = botMove(local, i);
      if (c.type === 'end' && (rush.votes.includes(i) || rob >= 0)) continue;
      if (c.type === 'play' && c.card === 'knight' && rob >= 0) continue;
      move(r, i, c.type === 'end' ? { type: 'vote' } : c, now);
      rush.botCursor = (i + 1) % n;
      return true;
    }
    return false;
  }
  const deadline = !!g.settings.seconds && now >= g.deadline;
  const pending = g.phase === 'discard' ? g.owed : g.phase === 'gold' ? g.sea?.gold : undefined;
  const actor = pending
    ? pending.findIndex((n, i) => n > 0 && (g.players[i].bot || deadline))
    : g.active;
  if (actor >= 0 && (g.players[actor].bot || deadline)) {
    const command =
      deadline && !g.players[actor].bot && ['special', 'action'].includes(g.phase)
        ? ({ type: 'end' } as const)
        : botMove(g, actor);
    move(r, actor, command, now);
    return true;
  }
  if (g.phase === 'action') {
    for (const offer of g.offers) {
      if (offer.by !== g.turn) continue;
      const bot = g.players.findIndex(
        (p, i) => p.bot && i !== g.turn && offer.answers[i] === undefined,
      );
      if (bot >= 0) {
        const give = Object.values(offer.give).reduce((a, b) => a + b),
          want = Object.values(offer.want).reduce((a, b) => a + b);
        move(
          r,
          bot,
          {
            type: 'respond',
            offer: offer.id,
            accept:
              give > 0 &&
              want > 0 &&
              !g.blocked?.[offer.by]?.includes(bot) &&
              canPay(g.players[bot].cards, offer.want) &&
              give >= want,
          },
          now,
        );
        return true;
      }
    }
  }
  return false;
}
function snapshot(r: Room, id: string) {
  const me = r.game?.players.findIndex((p) => p.id === id) ?? -1;
  return {
    code: r.code,
    host: id === r.owner,
    settings: r.settings,
    seats: r.seats.map((s) => ({
      name: s.name,
      id: s.id,
      bot: s.bot,
      color: s.color,
      ready: s.bot || r.ready.includes(s.id),
    })),
    self: id,
    revision: r.revision,
    frames: r.game?.phase === 'won' ? r.events.length : 0,
    game: r.game ? view(r.game, me) : null,
  };
}
export type Snapshot = ReturnType<typeof snapshot>;
function modify(r: Room, u: Identity, a: RoomAction, now: number) {
  const seat = r.seats.find((s) => s.id === u.id),
    host = r.owner === u.id;
  if (a.type === 'join' && seat) return;
  if (a.type === 'move') {
    ensure(r.game && seat && a.command.type !== 'rushRoll');
    move(
      r,
      r.game.players.findIndex((p) => p.id === u.id),
      a.command,
      now,
    );
    if (a.command.type === 'vote' && r.game.rush?.votes.length === r.game.players.length)
      move(r, 0, { type: 'rushRoll' }, now);
    return;
  }
  if (a.type === 'again') {
    ensure(host && r.game?.phase === 'won');
    r.game = null;
    r.events = [];
    r.ready = [u.id];
    r.settings.seed = randomInt(2 ** 32);
    return;
  }
  ensure(!r.game, 'Партия уже идёт.');
  switch (a.type) {
    case 'join':
      ensure(r.seats.length < r.settings.seats, 'Стол заполнен.');
      r.seats.push(newSeat(r, u));
      break;
    case 'ready':
      ensure(seat);
      r.ready = r.ready.includes(u.id) ? r.ready.filter((id) => id !== u.id) : [...r.ready, u.id];
      break;
    case 'bot':
      ensure(host);
      addBot(r);
      break;
    case 'remove':
      ensure(host && r.seats.some((s) => s.bot && s.id === a.id));
      r.seats = r.seats.filter((s) => s.id !== a.id);
      break;
    case 'color':
      ensure(seat && r.seats.every((s) => s === seat || s.color !== a.color));
      seat.color = a.color;
      break;
    case 'leave':
      ensure(seat);
      r.seats = r.seats.filter((s) => s !== seat);
      r.ready = r.ready.filter((id) => id !== u.id);
      if (host) r.owner = r.seats.find((s) => !s.bot)?.id ?? '';
      break;
    case 'start':
      ensure(
        host && r.seats.every((s) => s.bot || r.ready.includes(s.id)),
        'Подождите, пока все будут готовы.',
      );
      begin(r, now);
      break;
  }
}
async function body(req: IncomingMessage) {
  let s = '';
  for await (const chunk of req) {
    s += chunk;
    if (s.length > 8192) throw new Error('Слишком большой запрос.');
  }
  return JSON.parse(s || '{}');
}
export function roomApi(directory: string, secret: string) {
  const auth = createAuthCore({
    secret,
    issuer: process.env.JWT_ISSUER ?? 'gamehub',
    accessTtl: '15m',
    refreshTtl: '30d',
  });
  mkdirSync(directory, { recursive: true });
  const recent = new Map<string, number>();
  const path = (code: string) => join(directory, code + '.json');
  const save = (r: Room) => {
    r.revision++;
    writeFileSync(path(r.code) + '.tmp', JSON.stringify(r));
    renameSync(path(r.code) + '.tmp', path(r.code));
  };
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const send = (status: number, data: unknown) => {
      res.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-islands-time': String(Date.now()),
      });
      res.end(JSON.stringify(data));
    };
    if (url.pathname === '/metrics') {
      const now = Date.now();
      for (const [id, t] of recent) if (now - t > 65000) recent.delete(id);
      send(200, { players: recent.size });
      return;
    }
    if (!url.pathname.startsWith('/api/')) {
      next();
      return;
    }
    try {
      const token = req.headers.authorization?.replace(/^Bearer /, '');
      if (!token) {
        send(401, { error: 'Требуется вход.' });
        return;
      }
      let user: Identity;
      if (/^guest\.[a-f0-9]{64}$/.test(token)) {
        user = {
          id: 'g-' + createHash('sha256').update(token).digest('hex').slice(0, 32),
          name: 'Гость ' + token.slice(-3).toUpperCase(),
        };
      } else {
        try {
          const claims = await auth.verify(token);
          ensure(claims.typ === 'access' && claims.sub);
          user = { id: claims.sub, name: claims.name };
        } catch {
          send(401, { error: 'Сессия истекла. Войдите в хаб снова.' });
          return;
        }
      }
      const input = req.method === 'POST' ? await body(req) : null;
      const now = Date.now();
      recent.set(user.id, now);
      if (url.pathname === '/api/rooms' && req.method === 'POST') {
        const { settings, practice } = z
          .object({ settings: settingsSchema, practice: z.boolean() })
          .parse(input);
        let code = '';
        do {
          code = Array.from(randomBytes(6), (v) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[v % 32]).join(
            '',
          );
        } while (existsSync(path(code)));
        const r: Room = {
          code,
          owner: user.id,
          seats: [],
          settings,
          ready: [user.id],
          game: null,
          revision: 0,
          events: [],
          startSeed: 0,
          started: 0,
          nextBot: 0,
        };
        r.seats.push(newSeat(r, user));
        if (practice) {
          while (r.seats.length < settings.seats) addBot(r);
          begin(r, now);
        }
        save(r);
        send(201, snapshot(r, user.id));
        return;
      }
      const code = url.pathname.replace('/api/rooms/', '');
      if (!codePattern.test(code) || !existsSync(path(code))) {
        send(404, { error: 'Комната не найдена.' });
        return;
      }
      // No await between read and atomic replacement: all commands in this single-server room serialize.
      const r = JSON.parse(readFileSync(path(code), 'utf8')) as Room;
      if (req.method === 'GET') {
        if (url.searchParams.has('frame')) {
          ensure(r.game?.phase === 'won');
          const frame = z.coerce
            .number()
            .int()
            .min(0)
            .max(r.events.length)
            .parse(url.searchParams.get('frame'));
          const g = createGame(r.seats, r.settings, randomFrom(r.startSeed), r.started);
          for (const event of r.events.slice(0, frame))
            apply(g, event.actor, event.command, randomFrom(event.seed), event.now);
          send(
            200,
            view(
              g,
              g.players.findIndex((p) => p.id === user.id),
            ),
          );
          return;
        }
        if (advance(r, now)) save(r);
        if (url.searchParams.get('since') === String(r.revision)) {
          res.writeHead(204, { 'cache-control': 'no-store', 'x-islands-time': String(Date.now()) });
          res.end();
          return;
        }
      } else if (req.method === 'POST') {
        const a = roomAction.parse(input.action);
        const actor = r.game?.players.findIndex((p) => p.id === user.id) ?? -1;
        // Independent Rush actions may arrive at the same revision. The rules still
        // validate the current board and hand, and a repeated action cannot be charged twice.
        const parallel =
          a.type === 'move' &&
          r.game?.rush &&
          r.game.phase === 'action' &&
          actor >= 0 &&
          Number.isSafeInteger(input.revision) &&
          input.revision < r.revision &&
          input.revision >= Math.max(r.rushFence ?? r.revision, r.lastMove?.[actor] ?? 0);
        if (a.type !== 'join' && input.revision !== r.revision && !parallel) {
          send(409, {
            error: 'Состояние стола изменилось. Повторите действие.',
            state: snapshot(r, user.id),
          });
          return;
        }
        modify(r, user, a, now);
        save(r);
      } else {
        send(405, { error: 'Метод не поддерживается.' });
        return;
      }
      send(200, snapshot(r, user.id));
    } catch (e) {
      send(400, {
        error:
          e instanceof z.ZodError
            ? 'Некорректная команда.'
            : e instanceof Error
              ? e.message
              : 'Ошибка команды.',
      });
    }
  };
}
