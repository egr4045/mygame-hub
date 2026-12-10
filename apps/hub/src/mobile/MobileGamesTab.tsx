import { ChevronRight, Play } from 'lucide-react';
import { gameStatusLabels } from '@mygame/shared-types/game-catalog';
import { coverUrl, gameGenre } from '../platform/gameArt.js';
import { GameHero } from '../components/GameHero.js';
/**
 * Mobile «Игры» tab — a single-column list of every game (playable first), each a tappable card.
 * Tapping a card opens a stacked full-screen detail (hero → play → recent changelog). The launch
 * flow is the shared `enterAndPlayGame` (identical to the desktop Play button); the changelog reuses
 * the SDK's `getChangelog`. No game logic is reimplemented here.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ChangelogEntry } from '@mygame/protocol';
import { getChangelog } from '@mygame/sdk';
import { GAMES, type GameInfo } from '../platform/games.js';
import { usePlatformStore } from '../platform/platformStore.js';
import { enterAndPlayGame } from '../platform/enterGameFlow.js';

const formatPublished = (publishedAt: number): string =>
  new Date(publishedAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

const GameCard = ({ game, featured, onOpen, onPlay }: {
  game: GameInfo;
  featured: boolean;
  onOpen: () => void;
  onPlay: () => void;
}) => (
  <article className="mhub-game-card">
    <img className="mhub-card-art" src={coverUrl(game.id, !featured)} data-launch-art={game.id} alt="" />
    <button type="button" className="mhub-card-detail" data-game-detail={game.id} onClick={onOpen} aria-label={`Подробнее об игре ${game.name}`}>
      <small>{gameGenre(game)}</small>
      <strong>{game.name}</strong>
      {game.status !== 'playable' && <span>{gameStatusLabels[game.status]}</span>}
    </button>
    {game.status === 'playable'
      ? <button className="mhub-play" aria-label={`Играть в ${game.name}`} onClick={onPlay}><Play size={16} fill="currentColor" aria-hidden="true" /></button>
      : <ChevronRight className="mhub-card-chevron" size={17} aria-hidden="true" />}
  </article>
);

const GameDetail = ({ game, onBack }: { game: GameInfo; onBack: () => void }): JSX.Element => {
  const selectGame = usePlatformStore((s) => s.selectGame);
  // null = still loading (skeletons), [] = loaded but empty.
  const [changelog, setChangelog] = useState<ChangelogEntry[] | null>(null);

  useEffect(() => {
    setChangelog(null);
    getChangelog(game.id)
      .then(setChangelog)
      .catch(() => setChangelog([]));
  }, [game.id]);

  return (
    <div className="hub-detail-motion" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <button onClick={onBack} className="hub-btn" style={{ alignSelf: 'flex-start', padding: '8px 16px', minHeight: 44 }}>
        ← Назад
      </button>

      <GameHero game={game} onPlay={g => enterAndPlayGame(g, selectGame)} />

      {/* Changelog */}
      <div>
        <div className="mhub-section-title">Обновления</div>
        {changelog === null ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="hub-skeleton" style={{ height: 56 }} />
            <div className="hub-skeleton" style={{ height: 56 }} />
          </div>
        ) : changelog.length === 0 ? (
          <div className="hub-card" style={{ padding: 16, color: 'var(--c-text-muted)', fontSize: 13 }}>
            Пока нет опубликованных обновлений.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {changelog.map((entry, i) => (
              <div
                key={entry.id}
                className="hub-card"
                style={{ padding: 16, borderLeft: `4px solid ${i === 0 ? 'var(--c-accent)' : 'var(--c-panel-border)'}` }}
              >
                <div style={{ color: i === 0 ? 'var(--c-accent)' : 'var(--c-text-primary)', fontWeight: 700, fontSize: 15 }}>
                  {entry.version}: {entry.title}
                </div>
                <div style={{ color: 'var(--c-text-muted)', fontSize: 12, margin: '6px 0 10px' }}>
                  {formatPublished(entry.publishedAt)}
                </div>
                <p style={{ color: 'var(--c-text-primary)', fontSize: 14, margin: 0, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
                  {entry.body}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const MobileGamesTab = (): JSX.Element => {
  const selectGame = usePlatformStore((s) => s.selectGame);
  const [detailId, setDetailId] = useState<string | null>(null);
  const previous = useRef<{ id: string; top: number } | null>(null);
  useLayoutEffect(() => {
    const panel = document.querySelector<HTMLElement>('.mhub-content');
    if (!panel) return;
    if (detailId) {
      panel.scrollTop = 0;
      panel.querySelector('button')?.focus({ preventScroll: true });
    } else if (previous.current) {
      panel.scrollTop = previous.current.top;
      panel.querySelector<HTMLElement>(`[data-game-detail="${previous.current.id}"]`)?.focus({ preventScroll: true });
      previous.current = null;
    }
  }, [detailId]);

  // Playable games first, then everything else (both keep registry order within their group).
  const ordered = [...GAMES].sort((a, b) => Number(b.status === 'playable') - Number(a.status === 'playable'));

  const detailGame = detailId ? GAMES.find((g) => g.id === detailId) ?? null : null;
  if (detailGame) return <GameDetail game={detailGame} onBack={() => setDetailId(null)} />;

  return (
    <div className="mhub-catalog">
      <h1>Игры</h1>
      {ordered.map((game, i) => (
        <GameCard
          key={game.id}
          game={game}
          featured={i === 0}
          onOpen={() => {
            previous.current = { id: game.id, top: document.querySelector('.mhub-content')?.scrollTop ?? 0 };
            setDetailId(game.id);
          }}
          onPlay={() => enterAndPlayGame(game, selectGame)}
        />
      ))}
    </div>
  );
};
