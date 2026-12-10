import type { GameInfo } from './games.js';
import type { InviteRole } from '@mygame/protocol';
import { getGameOrigin } from './games.js';
import { showLaunchOverlay } from './launchOverlay.js';
import { getHandoff, recordGameEnter, useCallStore, wakeGame, waitGameReady } from '@mygame/sdk';

interface LaunchOptions {
  room?: string;
  role?: InviteRole;
  callKey?: string;
  onNoOrigin?: ((gameId: string) => void) | undefined;
}

export async function launchGame(game: GameInfo, options: LaunchOptions = {}): Promise<void> {
  if (document.getElementById('mygame-launch-overlay')) return;
  const base = getGameOrigin(game);
  if (!base) {
    options.onNoOrigin?.(game.id);
    return;
  }
  if (!options.room) void recordGameEnter(game.id);
  const overlay = showLaunchOverlay(game, options.room, () => void launchGame(game, options));
  try {
    await wakeGame(game.id, overlay.signal);
    if (overlay.signal.aborted) return;
    overlay.update('Проверяем готовность игры…', 'checking');
    const url = new URL(`${base}/`);
    const ready = await waitGameReady(url.href, undefined, overlay.signal);
    if (overlay.signal.aborted) return;
    if (!ready) {
      overlay.fail('Игра пока не отвечает. Попробуйте ещё раз.');
      return;
    }
    overlay.update('Подготавливаем вход…', 'session');
    const handoff = await getHandoff(overlay.signal);
    if (overlay.signal.aborted) return;
    if (!handoff) {
      overlay.fail('Не удалось подтвердить вход в аккаунт. Попробуйте ещё раз.');
      return;
    }
    url.searchParams.set('pt', handoff);
    if (options.room) url.searchParams.set('join', options.room);
    if (options.role === 'spectator') url.searchParams.set('spectate', '1');
    const call = useCallStore.getState();
    const key = options.callKey ?? (call.status !== 'idle' ? call.callKey : null);
    if (key) url.searchParams.set('call', key);
    overlay.update(options.room ? 'Открываем лобби…' : 'Открываем игру…', 'ready');
    await overlay.entered;
    if (!overlay.signal.aborted) window.location.assign(url.href);
  } catch {
    if (!overlay.signal.aborted) overlay.fail('Не удалось открыть игру. Проверьте соединение и повторите.');
  }
}

export function enterAndPlayGame(game: GameInfo, onNoOrigin?: (gameId: string) => void): void {
  void launchGame(game, { onNoOrigin });
}
