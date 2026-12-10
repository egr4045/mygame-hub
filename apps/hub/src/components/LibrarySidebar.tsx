import { Search, Star } from 'lucide-react';
import { coverUrl } from '../platform/gameArt.js';
import { useState } from 'react';
import { GAMES, type GameInfo } from '../platform/games.js';
import { usePlatformStore } from '../platform/platformStore.js';
import { useMenuStore } from '@mygame/sdk';

export const LibrarySidebar = ({
  selectedGameId,
  onSelectGame,
  onPlay,
  onOpenDiscussions,
}: {
  selectedGameId: string | null;
  onSelectGame: (id: string) => void;
  onPlay: (game: GameInfo) => void;
  onOpenDiscussions: (game: GameInfo) => void;
}): JSX.Element => {
  const favoriteGameIds = usePlatformStore((s) => s.favoriteGameIds);
  const toggleFavorite = usePlatformStore((s) => s.toggleFavorite);
  const [search, setSearch] = useState('');

  const query = search.trim().toLowerCase();
  const filtered = GAMES.filter(game =>
    [game.name, ...(game.aliases ?? [])].some(name => name.toLowerCase().includes(query)),
  );
  const groups = [
    { label: 'Избранное', games: filtered.filter(g => favoriteGameIds.includes(g.id)) },
    { label: 'Доступны', games: filtered.filter(g => g.status === 'playable') },
    { label: 'Скоро', games: filtered.filter(g => g.status === 'soon') },
    { label: 'Пока недоступны', games: filtered.filter(g => g.status === 'unavailable') },
    { label: 'На обслуживании', games: filtered.filter(g => g.status === 'maintenance') },
  ];

  return (
    <aside className="library-sidebar" aria-label="Каталог игр">

      <div className="hub-sidebar-heading">Каталог игр <span>{GAMES.length}</span></div>
      <div className="hub-library-search">
        <Search size={15} aria-hidden="true" />
        <input
          placeholder="Поиск"
          aria-label="Поиск игр"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="hub-input"
        />
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
        {!filtered.length && <p className="hub-search-empty" role="status">Игр не найдено</p>}
        {groups.filter(group => group.games.length > 0).map(({ label, games }) => (
          <section key={label} aria-label={label}>
            <div className="hub-library-group">{label}</div>
            {games.map(game => (
              <GameListItem
                key={game.id}
                game={game}
                selected={selectedGameId === game.id}
                isFavorite={favoriteGameIds.includes(game.id)}
                onClick={() => onSelectGame(game.id)}
                onPlay={onPlay}
                onOpenDiscussions={onOpenDiscussions}
                onToggleFavorite={toggleFavorite}
              />
            ))}
          </section>
        ))}
      </div>

    </aside>
  );
};

const GameListItem = ({
  game,
  selected,
  isFavorite,
  onClick,
  onPlay,
  onOpenDiscussions,
  onToggleFavorite,
}: {
  game: GameInfo;
  selected: boolean;
  isFavorite: boolean;
  onClick: () => void;
  onPlay: (game: GameInfo) => void;
  onOpenDiscussions: (game: GameInfo) => void;
  onToggleFavorite: (gameId: string) => void;
}) => {
  const playable = game.status === 'playable';
  const openMenu = useMenuStore((s) => s.openMenu);
  return (
    <button type="button" aria-pressed={selected}
      onClick={onClick}
      className="hub-row-hover hub-library-item"
      data-playable={playable}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openMenu(e.clientX, e.clientY, [
          ...(playable ? [{ label: '▶️ Играть', action: () => onPlay(game) }] : []),
          {
            label: isFavorite ? '💔 Убрать из избранного' : '🌟 В избранное',
            action: () => onToggleFavorite(game.id),
          },
          { label: '💬 Открыть обсуждения', action: () => onOpenDiscussions(game) },
        ]);
      }}
    >
      <img className="hub-library-thumb" src={coverUrl(game.id, true)} alt="" data-launch-art={game.id} />
      <span style={{ fontSize: '13px', fontWeight: selected ? 600 : 400, flex: 1 }}>
        {game.name}
      </span>
      {isFavorite && <Star aria-label="В избранном" size={13} />}
    </button>
  );
};
