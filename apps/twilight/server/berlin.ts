import {
  faction,
  other,
  type Card,
  type Choice,
  type Country,
  type Projection,
  type Side,
  type Step,
  type View,
} from '../src/types';

const locations: [string, boolean, string[]][] = [
  ['Тегель', true, ['Гатов', 'Рейхстаг', 'Александерплац']],
  ['Гатов', true, ['Тегель', 'Шёнеберг', 'Потсдам']],
  ['Темпельхоф', true, ['Шёнеберг', 'Карлсхорст', 'Александерплац']],
  ['Шёнеберг', false, ['Гатов', 'Темпельхоф', 'Рейхстаг', 'Потсдам']],
  ['Рейхстаг', false, ['Шёнеберг', 'Тегель', 'Александерплац']],
  ['Александерплац', false, ['Тегель', 'Темпельхоф', 'Рейхстаг', 'Карлсхорст']],
  ['Карлсхорст', false, ['Александерплац', 'Темпельхоф', 'Потсдам']],
  ['Потсдам', false, ['Шёнеберг', 'Гатов', 'Карлсхорст']],
];
type Effect = { place?: [string, number]; supply?: number; tension?: number; prestige?: number };
type BerlinCard = Card & { effect: Effect };
const deck: BerlinCard[] = [];
function event(name: string, side: Card['side'], ops: number, effect: Effect) {
  const text = [
    effect.place && `Влияние в пункте «${effect.place[0]}» +${effect.place[1]}.`,
    effect.supply && `Снабжение ${signed(effect.supply)}.`,
    effect.tension && `Напряжённость ${signed(effect.tension)}.`,
    effect.prestige && `Престиж стороны события +${effect.prestige}.`,
  ]
    .filter(Boolean)
    .join(' ');
  deck.push({ id: 201 + deck.length, name, side, ops, text, effect });
}
function signed(n: number) {
  return n > 0 ? '+' + n : String(n);
}
event('Воздушный мост', 'Us', 3, { supply: 2 });
event('Разгрузка в Темпельхофе', 'Us', 2, { place: ['Темпельхоф', 2] });
event('Строительство полосы', 'Us', 3, { place: ['Тегель', 2] });
event('Британский экипаж', 'Us', 2, { place: ['Гатов', 1], supply: 1 });
event('Городское собрание', 'Us', 2, { place: ['Шёнеберг', 2] });
event('Радио американского сектора', 'Us', 3, { place: ['Рейхстаг', 1], prestige: 1 });
event('Уголь для электростанций', 'Us', 2, { supply: 1, prestige: 1 });
event('Закрытые переезды', 'Ussr', 3, { supply: -2 });
event('Пересмотр пропусков', 'Ussr', 2, { place: ['Потсдам', 2] });
event('Советская комендатура', 'Ussr', 3, { place: ['Карлсхорст', 2] });
event('Собрание на площади', 'Ussr', 2, { place: ['Александерплац', 2] });
event('Восточное радио', 'Ussr', 2, { place: ['Рейхстаг', 1], prestige: 1 });
event('Проверка грузов', 'Ussr', 3, { place: ['Тегель', 1], supply: -1 });
event('Зимний дефицит', 'Ussr', 2, { supply: -1, prestige: 1 });
event('Переговоры в Москве', 'Neutral', 3, { tension: -2 });
event('Четыре коменданта', 'Neutral', 2, { tension: -1, prestige: 1 });
event('Городская пресса', 'Neutral', 2, { place: ['Рейхстаг', 2] });
event('Соглашение о коридорах', 'Neutral', 3, { supply: 1, tension: -1 });

type Game = {
  turn: number;
  ply: number;
  active: Side;
  vp: number;
  supply: number;
  tension: number;
  board: Country[];
  hands: Record<Side, BerlinCard[]>;
  draw: BerlinCard[];
  discard: BerlinCard[];
  card: BerlinCard | null;
  ops: number;
  allowed: string[];
  log: string[];
  winner: View['winner'];
};
const clamp = (n: number, max: number) => Math.min(max, Math.max(0, n));
const amount = (side: Side) => (side === 'Us' ? 'us' : 'ussr');
function control(c: Country): Side | null {
  if (c.us - c.ussr >= c.stability) return 'Us';
  if (c.ussr - c.us >= c.stability) return 'Ussr';
  return null;
}
function shuffled<T>(items: T[], rand: () => number) {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
function deal(g: Game, rand: () => number) {
  for (let n = 0; n < 4; n++)
    for (const side of ['Ussr', 'Us'] as const) {
      if (g.hands[side].length >= 4) continue;
      if (!g.draw.length) g.draw = shuffled(g.discard.splice(0), rand);
      g.hands[side].push(g.draw.pop()!);
    }
}
function initial(rand: () => number): Game {
  const board = locations.map(([name, keyState, neighbors]) => ({
    name,
    region: 'Berlin',
    keyState,
    neighbors,
    stability: 2,
    us: name === 'Шёнеберг' ? 2 : name === 'Темпельхоф' ? 1 : 0,
    ussr: name === 'Карлсхорст' ? 2 : name === 'Александерплац' ? 1 : 0,
  }));
  const g: Game = {
    turn: 1,
    ply: 0,
    active: 'Ussr',
    vp: 0,
    supply: 2,
    tension: 1,
    board,
    hands: { Us: [], Ussr: [] },
    draw: shuffled(deck, rand),
    discard: [],
    card: null,
    ops: 0,
    allowed: [],
    log: ['Июнь 1948 · началась блокада Берлина.'],
    winner: null,
  };
  deal(g, rand);
  return g;
}
function score(g: Game, side: Side, points: number) {
  g.vp += side === 'Us' ? points : -points;
}
function resolveEvent(g: Game, card: BerlinCard) {
  const side = card.side === 'Neutral' ? g.active : card.side;
  const e = card.effect;
  if (e.place) g.board.find((c) => c.name === e.place![0])![amount(side)] += e.place[1];
  g.supply = clamp(g.supply + (e.supply ?? 0), 4);
  g.tension = clamp(g.tension + (e.tension ?? 0), 5);
  score(g, side, e.prestige ?? 0);
  g.log.push(`${faction[side]} · ${card.name}. ${card.text}`);
}
function finishAction(g: Game, rand: () => number) {
  if (g.card) g.discard.push(g.card);
  g.card = null;
  g.ops = 0;
  g.allowed = [];
  g.ply++;
  if (g.ply < 4) {
    g.active = other(g.active);
    return;
  }
  const airports = g.board.filter((c) => c.keyState);
  if (airports.filter((c) => control(c) === 'Us').length >= 2) g.supply = clamp(g.supply + 1, 4);
  if (airports.filter((c) => control(c) === 'Ussr').length >= 2) g.supply = clamp(g.supply - 1, 4);
  const delta = Math.sign(g.supply - 2);
  g.vp += delta;
  g.log.push(
    `Раунд ${g.turn} · снабжение ${g.supply}/4. ${delta ? 'Очко престижа за снабжение — ' + faction[delta > 0 ? 'Us' : 'Ussr'] : 'Очков престижа за снабжение нет'}.`,
  );
  if (g.turn === 6) {
    for (const country of g.board) {
      const owner = control(country);
      if (owner) score(g, owner, country.keyState ? 2 : 1);
    }
    g.winner = { side: g.vp > 0 ? 'Us' : g.vp < 0 ? 'Ussr' : null, reason: 'BerlinScoring' };
    g.log.push('Май 1949 · блокада снята. Начислен престиж за контроль пунктов.');
  } else {
    g.turn++;
    g.ply = 0;
    g.active = g.turn % 2 ? 'Ussr' : 'Us';
    deal(g, rand);
  }
}
function choices(g: Game): Choice[] {
  if (g.winner) return [];
  if (!g.card)
    return g.hands[g.active].map((c) => ({
      key: 'card/' + c.id,
      label: 'Выбрать карту',
      card: c.id,
    }));
  if (!g.ops)
    return [
      { key: 'event', label: 'Разыграть событие' },
      { key: 'ops', label: `Влияние · ${g.card.ops} очка` },
      { key: 'pressure', label: 'Давление · +2 престижа, +2 напряжённости' },
    ];
  return [
    ...g.board
      .filter((c) => g.allowed.includes(c.name) && g.ops >= price(g, c))
      .map((c) => ({
        key: 'place/' + c.name,
        country: c.name,
        label: `Добавить влияние · ${price(g, c)} ОП`,
      })),
    { key: 'end', label: 'Завершить размещение' },
  ];
}
function price(g: Game, c: Country) {
  return control(c) === other(g.active) ? 2 : 1;
}
function apply(g: Game, key: string, rand: () => number) {
  if (key.startsWith('card/')) {
    const hand = g.hands[g.active];
    g.card = hand.splice(
      hand.findIndex((c) => 'card/' + c.id === key),
      1,
    )[0]!;
    return;
  }
  const card = g.card!;
  if (key === 'event' || ((key === 'ops' || key === 'pressure') && card.side === other(g.active)))
    resolveEvent(g, card);
  if (key === 'ops') {
    g.ops = card.ops;
    const bases = g.board.filter((c) => c[amount(g.active)] > 0);
    g.allowed = [...new Set(bases.flatMap((c) => [c.name, ...c.neighbors]))];
    g.log.push(`${faction[g.active]} · «${card.name}», ${card.ops} очка на влияние.`);
    return;
  }
  if (key.startsWith('place/')) {
    const c = g.board.find((c) => 'place/' + c.name === key)!;
    g.ops -= price(g, c);
    c[amount(g.active)]++;
    g.log.push(`${faction[g.active]} · +1 жетон влияния в пункте «${c.name}».`);
    if (g.ops > 0) return;
  } else if (key === 'pressure') {
    score(g, g.active, 2);
    g.tension = clamp(g.tension + 2, 5);
    g.log.push(`${faction[g.active]} · «${card.name}»: давление. Напряжённость — ${g.tension}/5.`);
    if (g.tension === 5) {
      g.winner = { side: other(g.active), reason: 'Escalation' };
      return;
    }
  }
  finishAction(g, rand);
}
function view(g: Game, me: Side): View {
  return {
    decider: g.active,
    turn: g.turn,
    round: Math.min(4, g.ply + 1),
    vp: g.vp,
    phase: 'Берлинский кризис',
    hand: g.hands[me],
    opponentCount: g.hands[other(me)].length,
    board: g.board,
    inPlay: g.card,
    actions: me === g.active ? choices(g) : [],
    tracks: [
      ['Снабжение', g.supply + ' / 4'],
      ['Напряжённость', g.tension + ' / 5'],
    ],
    notes: g.ops ? [`Осталось очков операций: ${g.ops}.`] : [],
    log: g.log,
    winner: g.winner,
    discard: g.discard,
    removed: [],
  };
}
function botChoice(g: Game, legal: Choice[]): string {
  if (!g.card) {
    const best = g.hands[g.active]
      .slice()
      .sort(
        (a, b) =>
          Number(a.side === other(g.active)) - Number(b.side === other(g.active)) || b.ops - a.ops,
      )[0]!;
    return 'card/' + best.id;
  }
  if (!g.ops) {
    if (g.tension < 3 && g.vp * (g.active === 'Us' ? 1 : -1) < 0) return 'pressure';
    if (g.card.side === g.active && (g.card.effect.supply || g.card.effect.prestige))
      return 'event';
    return 'ops';
  }
  const weight = (c: Country) =>
    (control(c) !== g.active ? 8 : 0) +
    (c.keyState ? 3 : 0) +
    (c[amount(g.active)] === c[amount(other(g.active))] + 1 ? 2 : 0);
  const best = g.board
    .filter((c) => legal.some((a) => a.country === c.name))
    .sort((a, b) => weight(b) - weight(a))[0];
  return best ? 'place/' + best.name : 'end';
}
export function berlin(seed: string, moves: Step[], bot: Side | null): Projection {
  let state = parseInt(seed.slice(-8), 16);
  const rand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const game = initial(rand);
  for (const step of moves) {
    if (game.active !== step.side || !choices(game).some((c) => c.key === step.key))
      throw new Error('Действие недоступно');
    apply(game, step.key, rand);
  }
  const added: Step[] = [];
  while (game.active === bot && !game.winner) {
    const key = botChoice(game, choices(game));
    added.push({ side: bot, key });
    apply(game, key, rand);
  }
  return { views: { Us: view(game, 'Us'), Ussr: view(game, 'Ussr') }, added };
}
