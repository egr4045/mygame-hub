import { Play } from 'lucide-react';
import { gameStatusLabels } from '@mygame/shared-types/game-catalog';
import type { GameInfo } from '../platform/games.js';
import { coverUrl, gameGenre } from '../platform/gameArt.js';

export function GameHero({ game, onPlay }: { game: GameInfo; onPlay: (game: GameInfo) => void }) {
  const cover = coverUrl(game.id);
  return (
    <section className="hub-game-hero">
      {cover && <img className="hub-hero-art" src={cover} alt="" data-launch-art={game.id} />}
      <div className="hub-hero-copy">
        <p className="hub-genre">{gameGenre(game)}</p>
        <h1>{game.name}</h1>
        <p className="hub-game-description">{game.tagline}</p>
        {game.status === 'playable' ? (
          <button type="button" className="hub-play-button" onClick={() => onPlay(game)}>
            <Play size={14} fill="currentColor" aria-hidden="true" /> ИГРАТЬ
          </button>
        ) : (
          <p className="hub-game-unavailable">
            <strong>{gameStatusLabels[game.status]}</strong>
          </p>
        )}
      </div>
    </section>
  );
}
