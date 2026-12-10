import type { GameInfo } from './games.js';

const genres: Record<string, string> = {
  twilight: 'Настольная стратегия',
  islands: 'Настольная стратегия',
  svoyak: 'Викторина',
  cards: 'Карточная стратегия',
  'example-game': 'Демо SDK',
  civa: 'Глобальная стратегия',
  leaders: 'Политическая игра',
};

export function coverUrl(id: string, thumbnail = false): string | undefined {
  return Object.hasOwn(genres, id) ? `${import.meta.env.BASE_URL}library-art/${id}${thumbnail ? '-tile' : ''}.webp` : undefined;
}

export function gameGenre(game: GameInfo): string {
  return genres[game.id] ?? 'Игра';
}
