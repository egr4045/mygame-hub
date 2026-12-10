import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyGameStatusOverrides, GAMES } from './games.js';
import { launchGame } from './enterGameFlow.js';
import { routeCallInvite, routeToInvite } from './inviteRouting.js';

const mocks = vi.hoisted(() => ({ addToast: vi.fn(), wakeGame: vi.fn(), recordGameEnter: vi.fn() }));
vi.mock('@mygame/sdk', () => ({
  ...mocks,
  useToastStore: { getState: () => ({ addToast: mocks.addToast }) },
}));

describe('игровые приглашения', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { location: { origin: 'https://hub.example' } });
    vi.stubGlobal('document', { getElementById: () => null });
  });
  afterEach(() => {
    applyGameStatusOverrides();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('не запускает закрытую игру по старому приглашению или сохранённой настройке', async () => {
    applyGameStatusOverrides(JSON.stringify({ civa: 'playable' }));
    const game = GAMES.find(g => g.id === 'civa')!;
    expect(game.status).toBe('soon');

    await launchGame(game);
    await routeToInvite({
      code: 'OLD', game: game.id, gameName: game.name, room: 'room', role: 'player',
      inviterName: 'Игрок', inviter: 'player',
    });
    expect(routeCallInvite({
      game: game.id, gameName: game.name, room: 'room', url: '/civa/',
      fromAccountId: 'player', fromName: 'Игрок',
    })).toBe(false);
    expect(mocks.wakeGame).not.toHaveBeenCalled();
    expect(mocks.recordGameEnter).not.toHaveBeenCalled();
    expect(mocks.addToast).toHaveBeenCalled();
  });

  it('возвращает опубликованную игру из обслуживания при удалении настройки', () => {
    const game = GAMES.find(g => g.id === 'islands')!;
    applyGameStatusOverrides(JSON.stringify({ islands: 'maintenance' }));
    expect(game.status).toBe('maintenance');
    applyGameStatusOverrides();
    expect(game.status).toBe('playable');
  });
});
