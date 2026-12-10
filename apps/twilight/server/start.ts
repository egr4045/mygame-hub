import { accessSync, constants } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { classicEnginePath } from './classic';
import { roomApi } from './rooms';
import { trainingApi } from './training';

const secret = process.env.JWT_SECRET;
if (!secret) throw new Error('JWT_SECRET is required');
accessSync(classicEnginePath, constants.X_OK);
const rooms = roomApi(process.env.TWILIGHT_DATA ?? join(homedir(), '.mygame', 'twilight'), secret);

const server = createServer((req, res) => {
  const fail = (status: number, message: string) => {
    if (res.headersSent || res.destroyed) return;
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ error: message }));
  };
  if (!req.url?.startsWith('/') || req.url.startsWith('//')) return fail(400, 'Некорректный адрес');
  trainingApi(req, res, () => {
    void rooms(req, res, () => fail(404, 'Страница не найдена')).catch((error: unknown) => {
      console.error('[twilight]', error);
      fail(500, 'Не удалось обработать запрос');
    });
  });
});

server.listen(Number(process.env.PORT ?? 5230), '0.0.0.0');
process.once('SIGTERM', () => server.close());
process.once('SIGINT', () => server.close());
