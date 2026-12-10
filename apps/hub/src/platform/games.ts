import { effectiveGameStatus, gameCatalog, gameLaunchBase, parseGameStatusOverrides, type GameInfo } from '@mygame/shared-types/game-catalog';

export type { GameInfo } from '@mygame/shared-types/game-catalog';

/** Product defaults are shared with admin. Status overrides apply to this hub instance. */
export const GAMES: GameInfo[] = gameCatalog
  .filter((game) => !game.developmentOnly || import.meta.env.DEV)
  .map((game) => ({ ...game }));
const defaults = new Map(gameCatalog.map((game) => [game.id, game]));

/** Apply admin status overrides (from the public platform settings) onto the registry in place —
 *  lets ops flip a game to «на обслуживании»/«скоро»/«играбельно» from apps/admin without a redeploy.
 *  Called once on hub boot before the first render; unknown ids/statuses are ignored. */
export const applyGameStatusOverrides = (json?: string): void => {
  const overrides = parseGameStatusOverrides(json);
  for (const g of GAMES) {
    g.status = effectiveGameStatus(defaults.get(g.id)!, overrides[g.id]);
  }
};

export const getGameOrigin = (game: GameInfo): string | null =>
  gameLaunchBase(game, new URL(window.location.origin), import.meta.env.DEV, Boolean(import.meta.env.VITE_SVOYAK_PORT));
