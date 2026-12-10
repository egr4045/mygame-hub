import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, resolve } from 'node:path';

const env = { ...process.env };
const portable = resolve('engine/target/w64devkit/bin');
if (process.platform === 'win32' && existsSync(portable)) {
  const pathKey = Object.keys(env).find((key) => key.toLowerCase() === 'path') ?? 'Path';
  env[pathKey] = portable + delimiter + env[pathKey];
  env.CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER = resolve(portable, 'gcc.exe');
}
const command = process.argv.includes('--test')
  ? ['test', '--workspace', '--lib', '--tests']
  : ['build'];
const result = spawnSync(
  'cargo',
  [...command, '--locked', '--release', '--manifest-path', 'engine/Cargo.toml'],
  { stdio: 'inherit', env },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
