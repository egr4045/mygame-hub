import { defineConfig } from 'vite';
import type * as Rooms from './server/rooms';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { join } from 'node:path';
export default defineConfig(({ command }) => ({
  base: process.env.VITE_BASE_PATH ?? '/',
  ssr: { noExternal: ['@mygame/auth-core'] },
  plugins: [
    react(),
    {
      name: 'islands-room-api',
      async configureServer(server) {
        if (process.env.VITEST) return;
        let source: typeof Rooms.roomApi | undefined, handler: ReturnType<typeof Rooms.roomApi>;
        server.middlewares.use((req, res, next) => {
          if (!req.url?.startsWith('/api/') && !req.url?.startsWith('/metrics')) return next();
          void server
            .ssrLoadModule('/server/rooms.ts')
            .then((module) => {
              const api = (module as typeof Rooms).roomApi;
              if (source !== api) {
                handler = api(
                  process.env.ISLANDS_DATA ?? join(homedir(), '.mygame', 'islands-dev'),
                  process.env.JWT_SECRET ?? 'dev-only-change-me',
                );
                source = api;
              }
              return handler(req, res, next);
            })
            .catch(next);
        });
      },
    },
  ],
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias:
      command === 'serve'
        ? {
            '@mygame/sdk': fileURLToPath(
              new URL('../../packages/sdk/src/index.ts', import.meta.url),
            ),
          }
        : {},
  },
  server: { host: true, port: 5220, strictPort: true },
}));
