import { defineConfig, type Connect } from 'vite';
import react from '@vitejs/plugin-react';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { trainingApi } from './server/training';
import { roomApi } from './server/rooms';

function install({ middlewares }: { middlewares: Connect.Server }) {
  middlewares.use(trainingApi);
  middlewares.use(
    roomApi(
      process.env.TWILIGHT_DATA ?? join(homedir(), '.mygame', 'twilight'),
      process.env.JWT_SECRET ?? 'dev-only-change-me',
    ),
  );
}
export default defineConfig({
  base: process.env.VITE_BASE_PATH ?? '/',
  plugins: [
    react(),
    { name: 'twilight-room-api', configureServer: install, configurePreviewServer: install },
  ],
  server: {
    port: 5230,
    strictPort: true,
    host: '127.0.0.1',
    watch: { ignored: ['**/engine/target/**'] },
  },
  preview: { port: 5230, strictPort: true, host: '127.0.0.1' },
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      '@mygame/sdk': fileURLToPath(new URL('../../packages/sdk/src/index.ts', import.meta.url)),
    },
  },
});
