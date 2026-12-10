import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAuthCore } from '@mygame/auth-core';
import { roomApi } from '../server/rooms';
import type { RoomView } from '../src/types';

const clean: (() => void)[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  while (clean.length) clean.pop()!();
});
async function listen(dir: string) {
  const handler = roomApi(dir, 'test-secret');
  const http = createServer((req, res) => void handler(req, res, () => res.end()));
  await new Promise<void>((ok) => http.listen(0, '127.0.0.1', ok));
  clean.push(() => {
    http.close();
    http.closeAllConnections();
  });
  const address = http.address();
  if (!address || typeof address === 'string') throw new Error('test port');
  return 'http://127.0.0.1:' + address.port + '/api/rooms';
}

it('counts active players once, expires idle seats and accepts platform access tokens', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gamehub-twilight-presence-'));
  clean.push(() => rmSync(dir, { recursive: true, force: true }));
  const base = await listen(dir);
  const auth = createAuthCore({ secret: 'test-secret', issuer: 'gamehub', accessTtl: '15m', refreshTtl: '30d' });
  const token = await auth.signAccess('player', 'Игрок');
  const ping = (value: string) => fetch(new URL('/api/presence', base), { headers: { authorization: 'Bearer ' + value } });
  const metrics = () => fetch(new URL('/metrics', base)).then(r => r.json());
  expect((await ping(await auth.signRefresh('player', 'Игрок'))).status).toBe(401);
  expect(await metrics()).toEqual({ players: 0 });
  expect((await ping(token)).status).toBe(204);
  expect((await ping(token)).status).toBe(204);
  expect(await metrics()).toEqual({ players: 1 });
  expect((await ping('guest.' + 'a'.repeat(64))).status).toBe(204);
  expect(await metrics()).toEqual({ players: 2 });
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 66_000);
  expect(await metrics()).toEqual({ players: 0 });
});
describe.each(['classic', 'berlin'])('%s room', (mode) => {
  it('isolates seats, serializes simultaneous moves and restores the room on restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gamehub-twilight-test-'));
    clean.push(() => rmSync(dir, { recursive: true, force: true }));
    let base = await listen(dir);
    const req = (id: string, path: string, body?: object) =>
      fetch(base + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          authorization: 'Bearer guest.' + id.repeat(64),
          'content-type': 'application/json',
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    const a = (await (
      await req('a', '', { mode, side: 'Ussr', practice: false })
    ).json()) as RoomView;
    expect(a.game).toBeNull();
    const path = '/' + a.code;
    const b = (await (await req('b', path, { action: 'join' })).json()) as RoomView;
    expect(b.me).toBe('Us');
    expect(b.game!.actions).toEqual([]);
    expect((await req('c', path)).status).toBe(403);
    expect((await req('c', path, { action: 'join' })).status).toBe(409);
    const before = (await (await req('a', path)).json()) as RoomView;
    const command = {
      action: 'move',
      revision: before.revision,
      key: before.game!.actions[0]!.key,
    };
    expect((await req('b', path, command)).status).toBe(400);
    const simultaneous = await Promise.all([req('a', path, command), req('a', path, command)]);
    expect(simultaneous.map((r) => r.status).sort()).toEqual([200, 409]);
    const current = await (await req('a', path)).json();
    base = await listen(dir);
    expect(await (await req('a', path)).json()).toEqual(current);
    expect((await req('a', path + '?since=' + current.revision)).status).toBe(204);
  });
});
