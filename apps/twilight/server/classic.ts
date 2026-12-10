import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { localizeClassic } from './localizeClassic';
import type { Projection, Side, Step } from '../src/types';

export const classicEnginePath = process.env.TWILIGHT_ENGINE ?? fileURLToPath(
  new URL(
    '../engine/target/release/gamehub-twilight' + (process.platform === 'win32' ? '.exe' : ''),
    import.meta.url,
  ),
);

export function classic(
  seed: string,
  moves: Step[],
  bot: Side | null,
  scenario?: object,
): Promise<Projection> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      classicEnginePath,
      [],
      { windowsHide: true, timeout: 30000, maxBuffer: 8 * 1024 * 1024 },
      (err, output, detail) => {
        if (err) {
          reject(new Error(detail.trim() || err.message));
          return;
        }
        try {
          resolve(localizeClassic(JSON.parse(output) as Projection));
        } catch (error) {
          reject(error);
        }
      },
    );
    child.stdin?.on('error', reject);
    child.stdin?.end(JSON.stringify({ seed, moves, bot, scenario }));
  });
}
