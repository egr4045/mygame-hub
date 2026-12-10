import type { ContainerRuntime } from './ports.js';
import type { GameManifest } from './manifest.js';

/** The shared host pre-creates these game containers. The private control endpoint can only
 * start/stop those containers. Availability comes from the game's own metrics endpoint. */
export const managedGameIds = new Set(['svoyak', 'islands', 'twilight']);

export function managedContainers(controlUrl: string): ContainerRuntime {
  async function change(game: GameManifest, action: 'start' | 'stop'): Promise<void> {
    if (!managedGameIds.has(game.id)) throw new Error('Unmanaged game');
    const response = await fetch(new URL('/' + game.id + '/' + action, controlUrl), {
      method: 'POST',
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok && response.status !== 304) throw new Error('Game control returned ' + response.status);
  }
  return {
    async status(game) {
      try {
        const response = await fetch(game.activityUrl, {signal: AbortSignal.timeout(3000)});
        await response.body?.cancel();
        return response.ok ? 'running' : 'stopped';
      } catch {
        return 'stopped';
      }
    },
    up: (game) => change(game, 'start'),
    down: (game) => change(game, 'stop'),
  };
}
