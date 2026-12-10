import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { createAuthCore } from '@mygame/auth-core';
import {
  other,
  type Mode,
  type Side,
  type Step,
  type Projection,
  type RoomView,
} from '../src/types';
import { berlin } from './berlin';
import { classic } from './classic';

interface Seat {
  id: string;
  name: string;
}
interface Room {
  code: string;
  mode: Mode;
  revision: number;
  seed: string;
  moves: Step[];
  seats: Record<Side, Seat | null>;
  bot: Side | null;
}
class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  let buf = '';
  for await (const chunk of req) {
    buf += chunk.toString();
    if (buf.length > 4096) throw new HttpError(413, 'Слишком большой запрос');
  }
  try {
    const data: unknown = JSON.parse(buf || '{}');
    if (data && typeof data === 'object' && !Array.isArray(data))
      return data as Record<string, unknown>;
  } catch {
    /* malformed input */
  }
  throw new HttpError(400, 'Некорректный запрос');
}
export function roomApi(dir: string, secret: string) {
  mkdirSync(dir, { recursive: true });
  const auth = createAuthCore({
    secret,
    issuer: process.env.JWT_ISSUER ?? 'gamehub',
    accessTtl: '15m',
    refreshTtl: '30d',
  });
  const cache = new Map<string, { revision: number; projection: Projection }>();
  const activePlayers = new Map<string, number>();
  const path = (code: string) => join(dir, code + '.json');
  const read = (code: string): Room => JSON.parse(readFileSync(path(code), 'utf8')) as Room;
  const compute = (r: Room) =>
    r.mode === 'classic' ? classic(r.seed, r.moves, r.bot) : berlin(r.seed, r.moves, r.bot);
  const full = (r: Room) => !!r.seats.Us && !!r.seats.Ussr;
  function remember(r: Room, projection: Projection) {
    if (cache.size >= 24) cache.delete(cache.keys().next().value!);
    cache.set(r.code, { revision: r.revision, projection });
  }
  function save(r: Room, projection?: Projection) {
    // A second request may have committed while the rules engine was running.
    if (existsSync(path(r.code)) && read(r.code).revision !== r.revision)
      throw new HttpError(409, 'Стол изменился. Повторите ход.');
    if (projection) r.moves.push(...projection.added);
    r.revision++;
    writeFileSync(path(r.code) + '.tmp', JSON.stringify(r), { mode: 0o600 });
    renameSync(path(r.code) + '.tmp', path(r.code));
    if (projection) remember(r, projection);
  }
  async function snapshot(r: Room, me: Side): Promise<RoomView> {
    let game = null;
    if (full(r)) {
      const saved = cache.get(r.code);
      const p = saved?.revision === r.revision ? saved.projection : await compute(r);
      if (saved?.revision !== r.revision) remember(r, p);
      game = p.views[me];
    }
    return {
      code: r.code,
      revision: r.revision,
      mode: r.mode,
      me,
      seats: { Us: r.seats.Us?.name ?? null, Ussr: r.seats.Ussr?.name ?? null },
      game,
    };
  }
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const send = (status: number, data?: unknown) => {
      res.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      });
      res.end(req.method === 'HEAD' || data === undefined ? undefined : JSON.stringify(data));
    };
    if (url.pathname === '/metrics') {
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(405);
      const cutoff = Date.now() - 65_000;
      for (const [id, seen] of activePlayers) if (seen < cutoff) activePlayers.delete(id);
      return send(200, { players: activePlayers.size });
    }
    if (url.pathname !== '/api/presence' && url.pathname !== '/api/rooms' &&
        !url.pathname.startsWith('/api/rooms/')) return next();
    try {
      const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')?.[1] ?? '';
      let seat: Seat;
      if (/^guest\.[a-f0-9]{64}$/.test(token)) {
        const id = createHash('sha256').update(token).digest('hex');
        seat = { id: 'guest/' + id, name: 'Гость ' + id.slice(0, 4).toUpperCase() };
      } else {
        try {
          const claims = await auth.verify(token);
          if (claims.typ !== 'access' || !claims.sub) throw new Error();
          seat = { id: 'account/' + claims.sub, name: claims.name };
        } catch {
          throw new HttpError(401, 'Сессия истекла. Войдите через хаб ещё раз.');
        }
      }
      if (url.pathname === '/api/presence') {
        if (req.method !== 'GET') return send(405);
        activePlayers.set(seat.id, Date.now());
        return send(204);
      }
      const data = req.method === 'POST' ? await body(req) : {};
      if (req.method === 'POST' && url.pathname === '/api/rooms') {
        const { mode, side, practice } = data;
        if (
          (mode !== 'classic' && mode !== 'berlin') ||
          (side !== 'Us' && side !== 'Ussr') ||
          typeof practice !== 'boolean'
        )
          throw new HttpError(400, 'Проверьте параметры партии');
        let code: string;
        do {
          code = randomBytes(5).toString('hex').toUpperCase();
        } while (existsSync(path(code)));
        const room: Room = {
          code,
          mode,
          seed: randomBytes(8).toString('hex'),
          revision: 0,
          seats: { Us: null, Ussr: null },
          bot: practice ? other(side) : null,
          moves: [],
        };
        room.seats[side] = seat;
        if (room.bot) room.seats[room.bot] = { id: 'bot', name: 'Компьютер' };
        save(room, full(room) ? await compute(room) : undefined);
        activePlayers.set(seat.id, Date.now());
        send(201, await snapshot(room, side));
        return;
      }
      const found = /^\/api\/rooms\/([0-9A-F]{10})$/.exec(url.pathname);
      if (!found || !existsSync(path(found[1]!))) throw new HttpError(404, 'Стол не найден');
      const r = read(found[1]!);
      let me: Side | null =
        r.seats.Us?.id === seat.id ? 'Us' : r.seats.Ussr?.id === seat.id ? 'Ussr' : null;
      if (req.method === 'POST' && data.action === 'join' && !me) {
        if (full(r)) throw new HttpError(409, 'Оба места за столом заняты');
        me = r.seats.Us ? 'Ussr' : 'Us';
        r.seats[me] = seat;
        save(r, await compute(r));
      }
      if (!me) throw new HttpError(403, 'Сначала займите место за столом');
      if (req.method === 'POST' && data.action === 'move') {
        if (data.revision !== r.revision)
          throw new HttpError(409, 'Стол изменился. Повторите ход.');
        const { game } = await snapshot(r, me);
        const choice = game?.actions.find((a) => a.key === data.key);
        if (!choice) throw new HttpError(400, 'Сейчас это действие недоступно');
        r.moves.push({ side: me, key: choice.key });
        save(r, await compute(r));
      } else if (req.method !== 'GET' && !(req.method === 'POST' && data.action === 'join')) {
        throw new HttpError(400, 'Неизвестное действие');
      }
      activePlayers.set(seat.id, Date.now());
      if (req.method === 'GET' && url.searchParams.get('since') === String(r.revision)) {
        send(204);
        return;
      }
      send(200, await snapshot(r, me));
    } catch (err) {
      if (!(err instanceof HttpError)) console.error('[twilight]', err);
      send(err instanceof HttpError ? err.status : 500, {
        error:
          err instanceof HttpError ? err.message : 'Не удалось обработать ход. Партия сохранена.',
      });
    }
  };
}
