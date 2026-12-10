import { chmod, cp, mkdir, readFile } from 'node:fs/promises';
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
const engineRoot = path.join(root, 'apps/twilight/engine');
const target = 'x86_64-unknown-linux-musl';
let engine = process.env.TWILIGHT_ENGINE_BINARY;
if (!engine) {
  const result = spawnSync('cargo', ['build', '--locked', '--release', '--target', target,
    '--target-dir', path.join(engineRoot, 'target')], { cwd: engineRoot, stdio: 'inherit' });
  if (result.status !== 0) throw new Error('Build the Twilight engine for ' + target + ' or set TWILIGHT_ENGINE_BINARY');
  engine = path.join(engineRoot, 'target', target, 'release/gamehub-twilight');
}
const elf = await readFile(engine);
if (elf.length < 64 || elf.toString('latin1', 0, 4) !== '\x7fELF' || elf[4] !== 2 ||
    elf[5] !== 1 || elf.readUInt16LE(18) !== 62) {
  throw new Error('TWILIGHT_ENGINE_BINARY must be an x86_64 Linux ELF compatible with Alpine musl');
}
// The release always talks to the same-origin gateway, including when built in a developer checkout.
const releaseEnv = Object.fromEntries(Object.entries(process.env)
  .filter(([name]) => !name.toUpperCase().startsWith('VITE_')));
releaseEnv.NODE_ENV = 'production';
const sdkRoot = path.join(root, 'packages/sdk');
const requireFromSdk = createRequire(path.join(sdkRoot, 'package.json'));
const sdkCli = path.join(path.dirname(requireFromSdk.resolve('tsup/package.json')), 'dist/cli-default.js');
const sdkBuild = spawnSync(process.execPath, [sdkCli], {cwd: sdkRoot, stdio: 'inherit', env: releaseEnv});
if (sdkBuild.status !== 0) throw new Error('SDK build failed');
const vendorDir = path.join(output, 'quiz-web/vendor');
await mkdir(vendorDir, {recursive: true});
await cp(path.join(sdkRoot, 'dist/mygame-sdk.global.js'), path.join(vendorDir, 'mygame-sdk.global.js'));
const apps = ['hub', 'admin', 'example-game', 'islands', 'twilight'];
for (const app of apps) {
  const appRoot = path.join(root, 'apps', app);
  const options = app === 'twilight' ? { envDir: false, configLoader: 'runner' } : { envDir: false };
  const result = spawnSync(process.execPath, ['--input-type=module', '--eval',
    `import { build } from 'vite'; await build(${JSON.stringify(options)});`,
  ], {
    cwd: appRoot, stdio: 'inherit',
    env: { ...releaseEnv, VITE_BASE_PATH: app === 'hub' ? '/' : '/' + app + '/' },
  });
  if (result.status !== 0) throw new Error('Build failed for ' + app);
  await cp(path.join(appRoot, 'dist'), path.join(output, 'public', app), {recursive: true});
}
const services = ['auth', 'chat', 'social', 'community', 'orchestrator'];
await mkdir(path.join(output, 'services'), {recursive: true});
const releaseEngine = path.join(output, 'services', 'gamehub-twilight');
await cp(engine, releaseEngine);
await chmod(releaseEngine, 0o755);
await build({
  absWorkingDir: root,
  entryPoints: {
    ...Object.fromEntries(services.map(name => [name, 'services/' + name + '/src/index.ts'])),
    islands: 'apps/islands/server/start.ts',
    twilight: 'apps/twilight/server/start.ts',
  },
  bundle: true, platform: 'node', target: 'node22', format: 'esm',
  outdir: path.join(output, 'services'), outExtension: {'.js': '.mjs'},
  banner: {js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);"},
  external: ['pg-native', 'bufferutil', 'utf-8-validate'],
});
