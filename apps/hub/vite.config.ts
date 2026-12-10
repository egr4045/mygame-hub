import { defineConfig, loadEnv, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: {
    port: 5180,
    host: true,
    // A local standalone Svoyak container serves the same /svoyak/ build as production.
    proxy: localGameProxy(mode),
  },
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      // Use SDK source for HMR. External games use the built package.
      '@mygame/sdk': fileURLToPath(new URL('../../packages/sdk/src/index.ts', import.meta.url)),
    },
  },
}));

function localGameProxy(mode: string): Record<string, string | ProxyOptions> {
  const { VITE_SVOYAK_PORT: port } = loadEnv(mode, process.cwd(), 'VITE_SVOYAK_PORT');
  if (!port) return {};
  return {
    '/svoyak/': {
      target: `http://127.0.0.1:${Number(port)}`,
      ws: true,
      rewrite: path => path.replace(/^\/svoyak/, ''),
    },
    '/auth/': 'http://127.0.0.1:8081',
    '/social.io/': { target: 'http://127.0.0.1:8083', ws: true },
    '/invite/': 'http://127.0.0.1:8083',
    '/chat.io/': { target: 'http://127.0.0.1:8084', ws: true },
    '/chat/': 'http://127.0.0.1:8084',
    '/community/': 'http://127.0.0.1:8085',
  };
}
