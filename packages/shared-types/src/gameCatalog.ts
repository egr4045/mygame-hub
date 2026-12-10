export interface GameInfo {
  id: string;
  name: string;
  tagline: string;
  status: 'playable' | 'soon' | 'unavailable' | 'maintenance';
  accent: string;
  emoji: string;
  path?: string;
  externalPort?: number;
  developmentOnly?: boolean;
  aliases?: readonly string[];
}

export const gameStatusLabels: Record<GameInfo['status'], string> = {
  playable: 'Доступна',
  soon: 'Скоро готова',
  unavailable: 'Пока недоступна',
  maintenance: 'На обслуживании',
};

export function parseGameStatusOverrides(json?: string): Record<string, GameInfo['status']> {
  if (!json) return {};
  try {
    const values: unknown = JSON.parse(json);
    if (!values || typeof values !== 'object' || Array.isArray(values)) return {};
    return Object.fromEntries(Object.entries(values).filter(([, value]) =>
      typeof value === 'string' && Object.hasOwn(gameStatusLabels, value),
    ));
  } catch {
    return {};
  }
}

export function effectiveGameStatus(game: GameInfo, override?: GameInfo['status']): GameInfo['status'] {
  // An old admin setting cannot publish a game whose route is closed in this release.
  return override === 'playable' || !override ? game.status : override;
}

/** Resolve only catalog routes; invites carry room data, never a trusted login destination. */
export function gameLaunchBase(game: GameInfo, hub: URL, useLocalPorts: boolean, proxySvoyak = false): string | null {
  if (game.status !== 'playable') return null;
  if (game.path && (!useLocalPorts || (game.id === 'svoyak' && proxySvoyak))) return `${hub.origin}/${game.path}`;
  if (useLocalPorts && game.externalPort) return `http://${hub.hostname}:${game.externalPort}`;
  return null;
}

export const gameCatalog: readonly GameInfo[] = [
  {
    id: 'civa',
    name: 'CIVA',
    tagline: 'Дипломатия и борьба за влияние в реальном времени.',
    status: 'soon',
    accent: '#3da9fc',
    emoji: '🌍',
    path: 'civa',
  },
  {
    id: 'svoyak',
    name: 'Своя игра',
    aliases: ['Свояк'],
    tagline: 'Выбирайте тему и нажимайте кнопку быстрее соперников.',
    status: 'playable',
    accent: '#49a05a',
    emoji: '🧠',
    path: 'svoyak',
    externalPort: 8089,
  },
  {
    id: 'islands',
    name: 'Острова',
    aliases: ['Колонист', 'Colonist'],
    tagline: 'Заселяйте остров, торгуйте с друзьями и боритесь за самую длинную дорогу.',
    status: 'playable',
    accent: '#338b89',
    emoji: '⛵',
    path: 'islands',
    externalPort: 5220,
  },
  {
    id: 'twilight',
    name: 'Сумеречная борьба',
    tagline: 'Дуэль США и СССР. Классическая кампания и Берлинский кризис.',
    status: 'unavailable',
    accent: '#a8543e',
    emoji: '🌐',
    path: 'twilight',
    externalPort: 5230,
  },
  {
    id: 'leaders',
    name: 'Leaders',
    tagline: 'Принимайте политические решения в прямом эфире.',
    status: 'unavailable',
    accent: '#c9a23d',
    emoji: '🏛️',
  },
  {
    id: 'example-game',
    developmentOnly: true,
    name: 'Example Game',
    tagline: 'Живой пример @mygame/sdk — для разработчиков',
    status: 'unavailable',
    accent: '#8f6ef0',
    emoji: '🧩',
    path: 'example-game',
    externalPort: 5190,
  },
  {
    id: 'cards',
    name: 'Spellforge',
    tagline: 'Коллекционная карточная игра · дуэли',
    status: 'unavailable',
    accent: '#d97b29',
    emoji: '🃏',
    path: 'cards',
    externalPort: 5210,
  },
];
