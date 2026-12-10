import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { roomApi } from '../server/rooms';
import type { RoomView } from '../src/types';

const clean: (() => void)[] = [];
afterEach(() => {
  while (clean.length) clean.pop()!();
});
describe.each(['classic', 'berlin'])('%s room', (mode) => {
  it('isolates seats, serializes simultaneous moves and restores the room on restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gamehub-twilight-test-'));
    clean.push(() => rmSync(dir, { recursive: true, force: true }));
    async function listen() {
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
    let base = await listen();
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
    base = await listen();
    expect(await (await req('a', path)).json()).toEqual(current);
    expect((await req('a', path + '?since=' + current.revision)).status).toBe(204);
  });
});
