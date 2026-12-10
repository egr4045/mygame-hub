import { Clock3, History, ArrowUpRight } from 'lucide-react';
import { GameHero } from './GameHero.js';
import { GAMES } from '../platform/games.js';
import { coverUrl, gameGenre } from '../platform/gameArt.js';
import { useEffect, useState } from 'react';
import { type GameInfo } from '../platform/games.js';
import { formatLastPlayed, formatLastReply, formatPlaytime } from '../platform/statsFormat.js';
import { useAchievementCatalogs } from '../platform/achievementsCatalog.js';
import { AchievementShowcase } from './AchievementShowcase.js';
import {
  useToastStore,
  getGameStats,
  getAchievements,
  getChangelog,
  getThreads,
  getThread as fetchThread,
  createThread,
  createPost,
} from '@mygame/sdk';
import type { ChangelogEntry, DiscussionPost, DiscussionThread, GameStat } from '@mygame/protocol';

const formatPublished = (publishedAt: number): string =>
  new Date(publishedAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

const formatPostTime = (createdAt: number): string =>
  new Date(createdAt).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const loadErrorToast = (what: string): void =>
  useToastStore.getState().addToast({
    type: 'system',
    title: 'Ошибка загрузки',
    content: `Не удалось загрузить ${what}. Попробуйте позже.`,
    icon: '⚠️',
  });

/** Shimmer placeholder rows shown while a list is still fetching (null state). */
const SkeletonRows = ({ count = 3, height = 40 }: { count?: number; height?: number }): JSX.Element => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
    {Array.from({ length: count }, (_, i) => (
      <div key={i} className="hub-skeleton" style={{ height }} />
    ))}
  </div>
);

export type GameDetailsTab = 'changelog' | 'discussions';

export const GameDetailsView = ({
  game,
  onPlay,
  activeTab,
  onTabChange,
  onSelectGame,
}: {
  onSelectGame: (gameId: string) => void;
  game: GameInfo | null;
  onPlay: (g: GameInfo) => void;
  activeTab: GameDetailsTab;
  onTabChange: (tab: GameDetailsTab) => void;
}): JSX.Element => {
  const [viewDiscussion, setViewDiscussion] = useState<string | null>(null);
  const [isCreatingDiscussion, setIsCreatingDiscussion] = useState(false);
  // undefined = still loading, null = loaded but no stat recorded for this game.
  const [stat, setStat] = useState<GameStat | null | undefined>(undefined);
  // For the lists: null = loading (render skeletons), [] = resolved empty (render empty copy).
  const [changelog, setChangelog] = useState<ChangelogEntry[] | null>(null);
  const [threads, setThreads] = useState<DiscussionThread[] | null>(null);
  const [threadDetail, setThreadDetail] = useState<{ thread: DiscussionThread; posts: DiscussionPost[] } | null>(null);
  const [newThreadTitle, setNewThreadTitle] = useState('');
  const [newThreadBody, setNewThreadBody] = useState('');
  const [replyText, setReplyText] = useState('');
  // Unlocked achievementIds for THIS game (null = still loading).
  const [unlockedIds, setUnlockedIds] = useState<Set<string> | null>(null);
  const { byGame: catalogsByGame, loading: catalogsLoading } = useAchievementCatalogs();
  const gameDefs = game ? (catalogsByGame.get(game.id) ?? []) : [];

  const resetSubViews = () => {
    setViewDiscussion(null);
    setIsCreatingDiscussion(false);
  };

  const gameId = game?.id;
  // Real per-game playtime/last-played, refreshed whenever the viewed game changes.
  useEffect(() => {
    setStat(undefined);
    if (!gameId) return;
    getGameStats()
      .then((res) => setStat(res?.stats.find((s) => s.gameId === gameId) ?? null))
      .catch(() => setStat(null));
  }, [gameId]);

  // Real changelog, refreshed whenever the viewed game changes.
  useEffect(() => {
    setChangelog(null);
    if (!gameId) return;
    getChangelog(gameId)
      .then(setChangelog)
      .catch(() => {
        setChangelog([]);
        loadErrorToast('обновления');
      });
  }, [gameId]);

  // Real discussion threads; reset any open thread/create-form when the viewed game changes.
  useEffect(() => {
    setThreads(null);
    resetSubViews();
    if (!gameId) return;
    getThreads(gameId)
      .then(setThreads)
      .catch(() => {
        setThreads([]);
        loadErrorToast('обсуждения');
      });
  }, [gameId]);

  // Real thread detail, refreshed whenever the open thread changes.
  useEffect(() => {
    setThreadDetail(null);
    if (!viewDiscussion || !gameId) return;
    void fetchThread(gameId, viewDiscussion).then(setThreadDetail);
  }, [viewDiscussion, gameId]);

  // The caller's unlocked achievements, narrowed to this game — drives the showcase's colour/lock.
  useEffect(() => {
    setUnlockedIds(null);
    if (!gameId) return;
    getAchievements()
      .then((res) => setUnlockedIds(new Set((res?.achievements ?? []).filter((a) => a.gameId === gameId).map((a) => a.achievementId))))
      .catch(() => setUnlockedIds(new Set()));
  }, [gameId]);

  const handleCreateThread = async () => {
    if (!game || !newThreadTitle.trim() || !newThreadBody.trim()) return;
    const created = await createThread(game.id, newThreadTitle.trim(), newThreadBody.trim());
    if (!created) return;
    setNewThreadTitle('');
    setNewThreadBody('');
    setIsCreatingDiscussion(false);
    setThreads(await getThreads(game.id));
    setViewDiscussion(created.id);
  };

  const handleReply = async () => {
    if (!game || !viewDiscussion || !replyText.trim()) return;
    const post = await createPost(viewDiscussion, replyText.trim());
    if (!post) return;
    setReplyText('');
    setThreadDetail(await fetchThread(game.id, viewDiscussion));
    setThreads(await getThreads(game.id));
  };

  if (!game) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--c-panel-solid)', color: 'var(--c-text-muted)' }}>
        Выберите игру из библиотеки
      </div>
    );
  }

  const otherGames = GAMES.filter(other => other.id !== game.id && other.status === 'playable');

  return (
    <div className="hub-game-details">

      <GameHero game={game} onPlay={onPlay} />
      <div className="hub-game-stats">
        <div className="hub-game-stat">
          <History aria-hidden="true" size={17} />
          <span className="hub-stat-label">Последний запуск</span>
          {stat === undefined ? (
            <div className="hub-skeleton" style={{ height: 14, width: 90 }} />
          ) : (
            <div style={{ fontSize: '13px', color: 'var(--c-text-primary)' }}>{formatLastPlayed(stat?.lastPlayedAt ?? null)}</div>
          )}
        </div>

        <div className="hub-game-stat">
          <Clock3 aria-hidden="true" size={17} />
          <span className="hub-stat-label">Время в игре</span>
          {stat === undefined ? (
            <div className="hub-skeleton" style={{ height: 14, width: 60 }} />
          ) : (
            <div style={{ fontSize: '13px', color: 'var(--c-text-primary)' }}>{formatPlaytime(stat?.secondsPlayed ?? 0, (stat?.lastPlayedAt ?? null) !== null)}</div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="hub-detail-tabs">
        {(
          [
            { id: 'changelog', label: 'Обзор' },
            { id: 'discussions', label: 'Обсуждения' },
          ] satisfies { id: GameDetailsTab; label: string }[]
        ).map((tab) => (
          <button type="button" aria-pressed={activeTab === tab.id}
            key={tab.id}
            onClick={() => {
              onTabChange(tab.id);
              resetSubViews();
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content Body */}
      <div key={activeTab} className="hub-detail-motion hub-detail-body">

        {activeTab === 'changelog' && (
          <div className="hub-overview-grid">
            <div style={{ flex: 2 }}>
              <h2 className="hub-section-heading">Обновления</h2>
              {changelog === null ? (
                <SkeletonRows count={3} height={40} />
              ) : changelog.length === 0 ? (
                <div className="hub-card" style={{ padding: 24, color: 'var(--c-text-muted)', fontSize: '13px' }}>
                  Пока нет опубликованных обновлений.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {changelog.map((entry, i) => (
                    <div key={entry.id} className="hub-card" style={{ padding: 24, borderLeft: `4px solid ${i === 0 ? 'var(--c-accent)' : 'var(--c-panel-border)'}` }}>
                      <div style={{ color: i === 0 ? 'var(--c-accent)' : 'var(--c-text-primary)', fontWeight: 700, marginBottom: 8, fontSize: '18px' }}>
                        {entry.version}: {entry.title}
                      </div>
                      <div style={{ color: 'var(--c-text-muted)', fontSize: '12px', marginBottom: 16 }}>Опубликовано {formatPublished(entry.publishedAt)}</div>
                      <p style={{ color: 'var(--c-text-primary)', fontSize: '14px', margin: 0, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{entry.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 16 }}>
                <h2 className="hub-section-heading">Достижения</h2>
                {gameDefs.length > 0 && unlockedIds && (
                  <span style={{ color: 'var(--c-text-muted)', fontSize: '13px' }}>
                    {gameDefs.filter((d) => unlockedIds.has(d.achievementId)).length} из {gameDefs.length}
                  </span>
                )}
              </div>
              <div className="hub-card" style={{ padding: 24 }}>
                {catalogsLoading || unlockedIds === null ? (
                  <SkeletonRows count={2} height={48} />
                ) : gameDefs.length === 0 ? (
                  <div style={{ color: 'var(--c-text-muted)', fontSize: '13px' }}>
                    У этой игры пока нет достижений.
                  </div>
                ) : (
                  <AchievementShowcase defs={gameDefs} unlocked={unlockedIds} />
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'changelog' && otherGames.length > 0 && (
          <section>
            <h2 className="hub-section-heading">Ещё в библиотеке</h2>
            <div className="hub-related">
              {otherGames.map(other => (
                <button key={other.id} className="hub-related-game" onClick={() => onSelectGame(other.id)}>
                  <img src={coverUrl(other.id)} alt="" loading="lazy" />
                  <span><small>{gameGenre(other)}</small><strong>{other.name}</strong></span>
                  <ArrowUpRight size={18} aria-hidden="true" />
                </button>
              ))}
            </div>
          </section>
        )}

        {activeTab === 'discussions' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

            {/* View Single Discussion */}
            {viewDiscussion && (
              <div className="mygame-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <button onClick={() => setViewDiscussion(null)} className="hub-btn">← Назад</button>
                  <h2 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--c-text-primary)', margin: 0 }}>{threadDetail?.thread.title ?? 'Загрузка…'}</h2>
                </div>

                {threadDetail && (
                  <>
                    <div className="hub-card" style={{ padding: 24 }}>
                      <div style={{ display: 'flex', gap: 16, borderBottom: '1px solid var(--c-panel-border)', paddingBottom: 16, marginBottom: 16 }}>
                        <div style={{ width: 48, height: 48, background: 'var(--c-accent)', borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '20px', color: '#fff' }}>
                          {threadDetail.thread.authorName[0]?.toUpperCase() ?? '?'}
                        </div>
                        <div>
                          <div style={{ color: 'var(--c-text-primary)', fontWeight: 600, fontSize: '16px' }}>{threadDetail.thread.authorName}</div>
                          <div style={{ color: 'var(--c-text-muted)', fontSize: '12px' }}>Опубликовано {formatPostTime(threadDetail.posts[0]?.createdAt ?? threadDetail.thread.createdAt)}</div>
                        </div>
                      </div>
                      <div style={{ color: 'var(--c-text-primary)', fontSize: '15px', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                        {threadDetail.posts[0]?.body}
                      </div>
                    </div>

                    {threadDetail.posts.length > 1 && (
                      <div style={{ paddingLeft: 32, display: 'flex', flexDirection: 'column', gap: 16 }}>
                        {threadDetail.posts.slice(1).map((p) => (
                          <div key={p.id} className="hub-card" style={{ padding: 16, borderLeft: '2px solid var(--c-positive)' }}>
                            <div style={{ color: 'var(--c-text-primary)', fontWeight: 600, fontSize: '14px', marginBottom: 8 }}>
                              {p.authorName} <span style={{ color: 'var(--c-text-muted)', fontSize: '12px', fontWeight: 400 }}>• {formatPostTime(p.createdAt)}</span>
                            </div>
                            <div style={{ color: 'var(--c-text-primary)', fontSize: '14px', whiteSpace: 'pre-wrap' }}>{p.body}</div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <textarea
                        placeholder="Написать комментарий..."
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        className="hub-input"
                        style={{ width: '100%', height: 100, padding: 12, resize: 'vertical' }}
                      />
                      <button
                        onClick={() => void handleReply()}
                        disabled={!replyText.trim()}
                        className="hub-btn hub-btn-primary"
                        style={{ alignSelf: 'flex-end', padding: '10px 24px' }}
                      >
                        Отправить
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Create Discussion */}
            {isCreatingDiscussion && (
              <div className="mygame-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <button onClick={() => setIsCreatingDiscussion(false)} className="hub-btn">← Отмена</button>
                  <h2 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--c-text-primary)', margin: 0 }}>Создать новую тему</h2>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <input
                    placeholder="Заголовок темы (например: Как пройти уровень 4?)"
                    value={newThreadTitle}
                    onChange={(e) => setNewThreadTitle(e.target.value)}
                    className="hub-input"
                    style={{ width: '100%', padding: '12px 16px', fontSize: '16px' }}
                  />
                  <textarea
                    placeholder="Опишите вашу проблему, идею или вопрос в деталях..."
                    value={newThreadBody}
                    onChange={(e) => setNewThreadBody(e.target.value)}
                    className="hub-input"
                    style={{ width: '100%', height: 200, padding: '12px 16px', fontSize: '15px', resize: 'vertical' }}
                  />

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 16 }}>
                    <button
                      onClick={() => void handleCreateThread()}
                      disabled={!newThreadTitle.trim() || !newThreadBody.trim()}
                      className="hub-btn hub-btn-primary"
                      style={{ padding: '12px 32px', fontSize: 16 }}
                    >
                      Опубликовать
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Discussions List */}
            {!viewDiscussion && !isCreatingDiscussion && (
              <div className="mygame-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h2 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--c-text-primary)' }}>ОБСУЖДЕНИЯ</h2>
                  <button onClick={() => setIsCreatingDiscussion(true)} className="hub-btn hub-btn-primary">Новая тема</button>
                </div>

                {threads === null ? (
                  <SkeletonRows count={3} height={64} />
                ) : threads.length === 0 ? (
                  <div className="hub-card" style={{ padding: 24, color: 'var(--c-text-muted)', fontSize: '13px' }}>
                    Пока нет обсуждений. Начните первое!
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {threads.map((thread, i) => (
                      <div
                        key={thread.id}
                        onClick={() => setViewDiscussion(thread.id)}
                        className="hub-card hub-row-hover"
                        style={{ padding: '16px 24px', borderLeft: `4px solid ${i === 0 ? 'var(--c-accent)' : 'var(--c-panel-border)'}`, cursor: 'pointer' }}
                      >
                        <div style={{ color: 'var(--c-text-primary)', fontWeight: 600, fontSize: '16px', marginBottom: 8 }}>{thread.title}</div>
                        <div style={{ display: 'flex', gap: 16, fontSize: '12px', color: 'var(--c-text-muted)' }}>
                          <span>Автор: {thread.authorName}</span>
                          <span>💬 {thread.replyCount} {thread.replyCount === 1 ? 'ответ' : 'ответов'}</span>
                          {thread.replyCount > 0 && (
                            <span>Последний ответ: {formatLastReply(thread.lastReplyAt)}</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

          </div>
        )}

      </div>

    </div>
  );
};
