import { cp, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const output = process.argv[2];
if (!output || !path.isAbsolute(output)) throw new Error('Provide an absolute release output directory');
const requireFromHub = createRequire(path.join(root, 'apps/hub/package.json'));
const requireFromVite = createRequire(requireFromHub.resolve('vite/package.json'));
const { build } = requireFromVite('esbuild');
const sdkRoot = path.join(root, 'packages/sdk');
const requireFromSdk = createRequire(path.join(sdkRoot, 'package.json'));
const sdkCli = path.join(path.dirname(requireFromSdk.resolve('tsup/package.json')), 'dist/cli-default.js');
const sdkBuild = spawnSync(process.execPath, [sdkCli], {cwd: sdkRoot, stdio: 'inherit'});
if (sdkBuild.status !== 0) throw new Error('SDK build failed');
const vendorDir = path.join(output, 'quiz-web/vendor');
await mkdir(vendorDir, {recursive: true});
await cp(path.join(sdkRoot, 'dist/mygame-sdk.global.js'), path.join(vendorDir, 'mygame-sdk.global.js'));
const apps = ['hub', 'admin', 'example-game', 'islands'];
for (const app of apps) {
  const appRoot = path.join(root, 'apps', app);
  const local = createRequire(path.join(appRoot, 'package.json'));
  const cli = path.join(path.dirname(local.resolve('vite/package.json')), 'bin/vite.js');
  const result = spawnSync(process.execPath, [cli, 'build'], {
    cwd: appRoot, stdio: 'inherit',
    env: { ...process.env, VITE_BASE_PATH: app === 'hub' ? '/' : '/' + app + '/' },
  });
  if (result.status !== 0) throw new Error('Build failed for ' + app);
  await cp(path.join(appRoot, 'dist'), path.join(output, 'public', app), {recursive: true});
}
const services = ['auth', 'chat', 'social', 'community', 'orchestrator'];
await mkdir(path.join(output, 'services'), {recursive: true});
await build({
  absWorkingDir: root,
  entryPoints: {
    ...Object.fromEntries(services.map(name => [name, 'services/' + name + '/src/index.ts'])),
    islands: 'apps/islands/server/start.ts',
  },
  bundle: true, platform: 'node', target: 'node22', format: 'esm',
  outdir: path.join(output, 'services'), outExtension: {'.js': '.mjs'},
  banner: {js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);"},
  external: ['pg-native', 'bufferutil', 'utf-8-validate'],
});
