import { it, expect } from 'vitest';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { roomApi, type Snapshot } from '../server/rooms';
import { defaults } from '../src/commands';
it('serializes competing actions, conceals hands from spectators and restores a room from disk', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'island-test-'));
  let handler = roomApi(folder, 'test-room-key');
  const server = createServer((req, res) => void handler(req, res, () => res.end()));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api/rooms';
  const request = (suffix: string, identity: number, payload?: unknown) =>
    fetch(url + suffix, {
      method: payload ? 'POST' : 'GET',
      headers: {
        authorization: 'Bearer guest.' + String(identity).repeat(64),
        'content-type': 'application/json',
      },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
  try {
    const r = (await (
      await request('', 1, { practice: false, settings: defaults(1, 2) })
    ).json()) as Snapshot;
    const path = '/' + r.code;
    await request(path, 2, { action: { type: 'join' } });
    const state = (await (await request(path, 2)).json()) as Snapshot;
    const ready = (await (
      await request(path, 2, { revision: state.revision, action: { type: 'ready' } })
    ).json()) as Snapshot;
    const started = (await (
      await request(path, 1, { revision: ready.revision, action: { type: 'start' } })
    ).json()) as Snapshot;
    const hostFirst = started.game!.active === started.game!.me;
    const owner = hostFirst ? 1 : 2;
    const current = (await (await request(path, owner)).json()) as Snapshot;
    const move = {
      revision: current.revision,
      action: {
        type: 'move',
        command: { type: 'build', kind: 'settlement', at: current.game!.legal.settlement[0] },
      },
    };
    const pair = await Promise.all([request(path, owner, move), request(path, owner, move)]);
    expect(pair.map((r) => r.status).sort()).toEqual([200, 409]);
    handler = roomApi(folder, 'test-room-key');
    const watch = (await (await request(path, 3)).json()) as Snapshot;
    expect(watch.game!.phase).toBe('setupRoad');
    expect(watch.game!.me).toBe(-1);
    expect(watch.game!.legal.road).toEqual([]);
    expect(watch.game).not.toHaveProperty('diceBag');
    expect(JSON.stringify(watch)).not.toContain('startSeed');
    const wrong = await request(path, 3, { ...move, revision: watch.revision });
    expect(wrong.status).toBe(400);

    // Start two human clients in Rush and race their votes against the same snapshot.
    const rush = (await (
      await request('', 1, {
        practice: false,
        settings: { ...defaults(2, 2, 'rush'), interval: 30 },
      })
    ).json()) as Snapshot;
    const rp = '/' + rush.code;
    const joined = (await (await request(rp, 2, { action: { type: 'join' } })).json()) as Snapshot;
    const both = (await (
      await request(rp, 2, { revision: joined.revision, action: { type: 'ready' } })
    ).json()) as Snapshot;
    let rs = (await (
      await request(rp, 1, { revision: both.revision, action: { type: 'start' } })
    ).json()) as Snapshot;
    while (rs.game!.phase.startsWith('setup')) {
      const actorId = rs.game!.players[rs.game!.active].name.endsWith('111') ? 1 : 2;
      const mine = (await (await request(rp, actorId)).json()) as Snapshot;
      const kind = mine.game!.phase === 'setupRoad' ? 'road' : 'settlement';
      rs = (await (
        await request(rp, actorId, {
          revision: mine.revision,
          action: { type: 'move', command: { type: 'build', kind, at: mine.game!.legal[kind][0] } },
        })
      ).json()) as Snapshot;
    }
    const vote = { revision: rs.revision, action: { type: 'move', command: { type: 'vote' } } };
    const votes = await Promise.all([request(rp, 1, vote), request(rp, 2, vote)]);
    expect(votes.map((r) => r.status)).toEqual([200, 200]);
    expect((await request(rp, 1, vote)).status).toBe(409);
    const rolled = (await (await request(rp, 1)).json()) as Snapshot;
    expect(rolled.game!.dice).toHaveLength(2);
    expect(rolled.game!.lastRoll?.id).toBe(1);
    const unchanged = await request(rp + '?since=' + rolled.revision, 3);
    expect(unchanged.status).toBe(204);
    expect(Number(unchanged.headers.get('x-islands-time'))).toBeGreaterThanOrEqual(
      rolled.game!.lastRoll!.at,
    );
    expect(rolled.game!.round).toBe(2);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(folder, { recursive: true, force: true });
  }
});
