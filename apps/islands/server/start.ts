import { createServer } from 'node:http';
import { resolve, extname, sep } from 'node:path';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { roomApi } from './rooms';
const secret = process.env.JWT_SECRET;
if (!secret) throw Error('JWT_SECRET is required');
const api = roomApi(process.env.ISLANDS_DATA ?? './data', secret),
  root = resolve('dist');
const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};
createServer(
  (req, res) =>
    void api(req, res, () => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const path = resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
      if (
        !['GET', 'HEAD'].includes(req.method ?? '') ||
        !path.startsWith(root + sep) ||
        !existsSync(path) ||
        !statSync(path).isFile()
      ) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, { 'content-type': mime[extname(path)] ?? 'application/octet-stream' });
      if (req.method === 'HEAD') res.end();
      else createReadStream(path).pipe(res);
    }),
).listen(Number(process.env.PORT ?? 5220), '0.0.0.0');
