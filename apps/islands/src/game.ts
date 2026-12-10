import {
  generateBoard,
  generateSeaBoard,
  resources,
  names,
  hand,
  total,
  shuffle,
  type Hand,
  type Board,
  type Resource,
} from './board';
import type { Command, Settings } from './commands';
import {
  addMove,
  visibleResourceEvents,
  type ResourceEvent,
  type ResourceMove,
  type ResourceParty,
} from './resourceEvents';
export type Card = 'knight' | 'roads' | 'plenty' | 'monopoly' | 'point';
export type Build = 'settlement' | 'city' | 'road' | 'ship';
export const costs: Record<Build | 'buy', Hand> = {
  ship: { ...hand(), wood: 1, wool: 1 },
  road: { ...hand(), wood: 1, brick: 1 },
  settlement: { ...hand(), wood: 1, brick: 1, wool: 1, grain: 1 },
  city: { ...hand(), ore: 3, grain: 2 },
  buy: { ...hand(), ore: 1, wool: 1, grain: 1 },
};
export const cardNames: Record<Card, string> = {
  knight: 'Рыцарь',
  roads: 'Строительство дорог',
  plenty: 'Изобилие',
  monopoly: 'Монополия',
  point: 'Победное очко',
};
export const colors = [
  '#ed684b',
  '#4889df',
  '#f3ba4a',
  '#f7f0dc',
  '#50af86',
  '#ac79ce',
  '#a47755',
  '#e592c0',
];
export interface Seat {
  id: string;
  name: string;
  bot: boolean;
  color: number;
}
interface Player extends Seat {
  cards: Hand;
  dev: Card[];
  fresh: Card[];
  knights: number;
}
export type Phase =
  | 'setupSettlement'
  | 'setupRoad'
  | 'roll'
  | 'action'
  | 'discard'
  | 'robber'
  | 'steal'
  | 'freeRoad'
  | 'special'
  | 'gold'
  | 'won';
interface Offer {
  id: number;
  by: number;
  give: Hand;
  want: Hand;
  answers: Record<number, boolean>;
}
export interface Game {
  sea?: {
    ships: boolean[];
    pirate: number;
    stealingAtSea: boolean;
    moved: boolean;
    built: number[];
    gold: number[];
    goldSources?: number[][];
  };
  rush?: {
    nextRoll: number;
    nextRobber: number;
    votes: number[];
    used: boolean[];
    pending: (Phase | null)[];
    free: number[];
    botCursor: number;
    forcedUntil: number;
  };
  rolls?: number[];
  board: Board;
  settings: Settings;
  players: Player[];
  buildings: ({ owner: number; city: boolean } | null)[];
  roads: number[];
  bank: Hand;
  deck: Card[];
  robber: number;
  phase: Phase;
  turn: number;
  active: number;
  round: number;
  setup: number;
  anchor: number;
  army: number;
  longest: number;
  lengths: number[];
  winner: number;
  dice: number[];
  lastRoll?: { id: number; at: number };
  resourceEvents?: ResourceEvent[];
  diceBag: number[];
  lastSum: number;
  sevens: number[];
  blocked?: number[][];
  used: boolean;
  resume: 'roll' | 'action';
  free: number;
  owed: number[];
  special: number[];
  offers: Offer[];
  serial: number;
  log: string[];
  deadline: number;
}
export function ensure(ok: unknown, msg = 'Этот ход сейчас недоступен.'): asserts ok {
  if (!ok) throw new Error(msg);
}
export const canPay = (bag: Hand, cost: Hand) => resources.every((r) => bag[r] >= cost[r]);
function transfer(
  g: Game,
  moves: ResourceMove[],
  giver: ResourceParty,
  recipient: ResourceParty,
  cards: Hand,
  hex?: number,
) {
  const from = giver === 'bank' ? g.bank : g.players[giver].cards;
  const to = recipient === 'bank' ? g.bank : g.players[recipient].cards;
  ensure(canPay(from, cards), 'Недостаточно ресурсов.');
  for (const r of resources) {
    from[r] -= cards[r];
    to[r] += cards[r];
    addMove(moves, hex === undefined ? giver : { hex }, recipient, r, cards[r]);
  }
}
export function createGame(
  seats: Seat[],
  settings: Settings,
  random = Math.random,
  now = Date.now(),
): Game {
  ensure(seats.length === settings.seats);
  ensure(settings.mode !== 'sea' || (seats.length >= 3 && seats.length <= 6));
  const players = shuffle(seats, random).map((s) => ({
    ...s,
    cards: hand(),
    dev: [] as Card[],
    fresh: [] as Card[],
    knights: 0,
  }));
  const board =
    settings.mode === 'sea'
      ? generateSeaBoard(settings.seed, seats.length, settings.layout)
      : generateBoard(settings.seed, seats.length, settings.layout);
  const tier = seats.length <= 4 ? 0 : seats.length <= 6 ? 1 : 2;
  const deck: Card[] = (['knight', 'point', 'roads', 'plenty', 'monopoly'] as Card[]).flatMap(
    (card, i) =>
      Array<Card>(
        [
          [14, 5, 2, 2, 2],
          [20, 5, 3, 3, 3],
          [26, 5, 4, 4, 4],
        ][tier][i],
      ).fill(card),
  );
  return {
    ...(settings.mode === 'sea'
      ? {
          sea: {
            ships: board.edges.map(() => false),
            pirate: board.tiles.findIndex((t) => t.terrain === 'sea'),
            stealingAtSea: false,
            moved: false,
            built: [],
            gold: players.map(() => 0),
          },
        }
      : {}),
    board,
    settings,
    players,
    roads: board.edges.map(() => -1),
    buildings: board.vertices.map(() => null),
    bank: hand([19, 24, 29][tier]),
    deck: shuffle(deck, random),
    robber: board.tiles.findIndex((t) => t.terrain === 'desert'),
    phase: 'setupSettlement',
    turn: 0,
    active: 0,
    round: 1,
    setup: 0,
    anchor: -1,
    army: -1,
    longest: -1,
    lengths: players.map(() => 0),
    winner: -1,
    dice: [],
    diceBag: [],
    lastSum: 0,
    sevens: players.map(() => 0),
    used: false,
    resume: 'roll',
    free: 0,
    owed: players.map(() => 0),
    special: [],
    offers: [],
    serial: 0,
    log: ['Стартовая расстановка'],
    deadline: now + (settings.seconds || 86400) * 1000,
  };
}
export function points(g: Game, i: number, hidden = false) {
  const foreign = new Set<number>();
  if (g.sea)
    g.buildings.forEach((b, j) => {
      if (b?.owner === i)
        for (const t of g.board.vertices[j].tiles) {
          const id = g.board.tiles[t].island;
          if (id) foreign.add(id);
        }
    });
  return (
    2 * foreign.size +
    g.buildings.reduce((n, b) => n + (b?.owner === i ? (b.city ? 2 : 1) : 0), 0) +
    (g.army === i ? 2 : 0) +
    (g.longest === i ? 2 : 0) +
    (hidden ? [...g.players[i].dev, ...g.players[i].fresh].filter((c) => c === 'point').length : 0)
  );
}
export function stock(g: Game, i: number) {
  const own = g.buildings.filter((b) => b?.owner === i);
  return {
    settlement: 5 - own.filter((b) => !b?.city).length,
    city: 4 - own.filter((b) => b?.city).length,
    road: 15 - g.roads.filter((p, j) => p === i && !g.sea?.ships[j]).length,
    ship: g.sea ? 15 - g.roads.filter((p, j) => p === i && g.sea!.ships[j]).length : 0,
  };
}
export function sites(g: Game, i: number, kind: Build): number[] {
  if (i !== g.active || stock(g, i)[kind] <= 0) return [];
  const link = kind === 'road' || kind === 'ship';
  const setup = g.phase === 'setupSettlement' || g.phase === 'setupRoad';
  if (
    !(
      g.phase === 'action' ||
      g.phase === 'special' ||
      (g.phase === 'freeRoad' && link) ||
      (g.phase === 'setupSettlement' && kind === 'settlement') ||
      (g.phase === 'setupRoad' && link)
    )
  )
    return [];
  if (!setup && g.phase !== 'freeRoad' && !canPay(g.players[i].cards, costs[kind])) return [];
  if (link)
    return g.board.edges.flatMap(({ a, b, tiles }, j) => {
      if (
        kind === 'ship' &&
        (!g.sea ||
          tiles.includes(g.sea.pirate) ||
          !(tiles.length === 1 || tiles.some((t) => g.board.tiles[t].terrain === 'sea')))
      )
        return [];
      if (kind === 'road' && tiles.every((t) => g.board.tiles[t].terrain === 'sea')) return [];
      if (g.roads[j] !== -1) return [];
      const connected = [a, b].some((v) =>
        g.phase === 'setupRoad'
          ? v === g.anchor
          : g.buildings[v]
            ? g.buildings[v]?.owner === i
            : g.board.vertices[v].edges.some(
                (e) => g.roads[e] === i && !!g.sea?.ships[e] === (kind === 'ship'),
              ),
      );
      return connected ? [j] : [];
    });
  return g.board.vertices.flatMap((v, j) => {
    if (kind === 'city') return g.buildings[j]?.owner === i && !g.buildings[j]?.city ? [j] : [];
    return v.tiles.some(
      (t) => g.board.tiles[t].terrain !== 'sea' && (!setup || !g.board.tiles[t].island),
    ) &&
      !g.buildings[j] &&
      v.neighbors.every((n) => !g.buildings[n]) &&
      (setup || v.edges.some((e) => g.roads[e] === i))
      ? [j]
      : [];
  });
}
export function routeLength(g: Game, owner: number) {
  const used = new Set<number>();
  function walk(vertex: number, previous = -1): number {
    if (used.size && g.buildings[vertex] && g.buildings[vertex]?.owner !== owner) return 0;
    let best = 0;
    for (const e of g.board.vertices[vertex].edges) {
      if (g.roads[e] !== owner || used.has(e)) continue;
      if (
        g.sea &&
        previous >= 0 &&
        g.sea.ships[e] !== g.sea.ships[previous] &&
        g.buildings[vertex]?.owner !== owner
      )
        continue;
      const { a, b } = g.board.edges[e];
      used.add(e);
      best = Math.max(best, 1 + walk(a === vertex ? b : a, e));
      used.delete(e);
    }
    return best;
  }
  return Math.max(0, ...g.board.vertices.map((_, i) => walk(i)));
}
function holder(scores: number[], old: number, min: number) {
  const max = Math.max(...scores);
  if (max < min) return -1;
  if (scores[old] === max) return old;
  return scores.filter((x) => x === max).length === 1 ? scores.indexOf(max) : -1;
}
export function rates(g: Game, i: number) {
  const rate = hand(4);
  for (const port of g.board.ports) {
    const { a, b } = g.board.edges[port.edge];
    if (![a, b].some((v) => g.buildings[v]?.owner === i)) continue;
    for (const r of resources)
      if (port.kind === 'any' || port.kind === r)
        rate[r] = Math.min(rate[r], port.kind === 'any' ? 3 : 2);
  }
  return rate;
}
export function payout(g: Game, sum: number, moves: ResourceMove[] = []) {
  const claims: { hex: number; owner: number; kind: Resource; count: number }[] = [];
  const received = g.players.map(() => hand());
  g.board.tiles.forEach((t, idx) => {
    if (t.number !== sum || idx === g.robber || t.terrain === 'desert' || t.terrain === 'sea')
      return;
    for (const v of t.vertices) {
      const b = g.buildings[v];
      if (b) {
        const count = b.city ? 2 : 1;
        if (t.terrain === 'gold' && g.sea) {
          g.sea.gold[b.owner] += count;
          const sources = (g.sea.goldSources ??= g.players.map(() => []));
          for (let k = 0; k < count; k++) sources[b.owner].push(idx);
        } else if (t.terrain !== 'gold')
          claims.push({ hex: idx, owner: b.owner, kind: t.terrain, count });
      }
    }
  });
  for (const r of resources) {
    const demand = claims.filter((c) => c.kind === r);
    if (
      new Set(demand.map((c) => c.owner)).size > 1 &&
      demand.reduce((n, c) => n + c.count, 0) > g.bank[r]
    )
      continue;
    for (const { owner, hex, count } of demand) {
      const n = Math.min(g.bank[r], count);
      g.bank[r] -= n;
      g.players[owner].cards[r] += n;
      received[owner][r] += n;
      addMove(moves, { hex }, owner, r, n);
    }
  }
  return received;
}
export const victims = (g: Game, i: number) => [
  ...new Set(
    (g.sea?.stealingAtSea
      ? g.board.edges.flatMap((e, j) =>
          e.tiles.includes(g.sea!.pirate) && g.sea!.ships[j] ? [g.roads[j]] : [],
        )
      : g.board.tiles[g.robber].vertices.map((v) => g.buildings[v]?.owner)
    ).filter((p): p is number => p !== undefined && p !== i && total(g.players[p].cards) > 0),
  ),
];
export function robberSites(g: Game, i: number) {
  return g.board.tiles.flatMap((t, j) =>
    (
      t.terrain === 'sea'
        ? !!g.sea && j !== g.sea.pirate
        : j !== g.robber &&
          (!g.settings.friendly ||
            t.vertices.every((v) => {
              const b = g.buildings[v];
              return !b || b.owner === i || points(g, b.owner) > 2;
            }))
    )
      ? [j]
      : [],
  );
}
function beginRobber(g: Game) {
  g.phase = robberSites(g, g.active).length ? 'robber' : g.resume;
}
function win(g: Game) {
  if (
    !g.phase.startsWith('setup') &&
    g.phase !== 'special' &&
    g.active === g.turn &&
    points(g, g.turn, true) >= g.settings.target
  ) {
    g.phase = 'won';
    g.winner = g.turn;
    g.offers = [];
  }
}
function finishTurn(g: Game) {
  const n = g.players.length;
  if (g.special.length) {
    g.phase = 'special';
    g.active = g.special.shift()!;
    return;
  }
  if (g.sea) {
    g.sea.moved = false;
    g.sea.built = [];
  }
  g.turn = (g.turn + 1) % n;
  g.active = g.turn;
  if (!g.turn) g.round++;
  g.used = false;
  const p = g.players[g.turn];
  p.dev.push(...p.fresh);
  p.fresh = [];
  g.phase = 'roll';
}
function diceRoll(g: Game, random: () => number) {
  if (!g.settings.balanced) return [1 + Math.floor(random() * 6), 1 + Math.floor(random() * 6)];
  if (g.diceBag.length <= 12) g.diceBag = Array.from({ length: 36 }, (_, i) => i);
  const pair = (i: number) => [1 + Math.floor(i / 6), 1 + (i % 6)];
  const weights = g.diceBag.map((i) => {
    const [a, b] = pair(i),
      sum = a + b;
    let w = sum === g.lastSum ? 0.7 : 1;
    if (sum === 7 && g.players.length === 2)
      w *= Math.max(0.25, Math.min(2, 1 + (g.sevens[1 - g.turn] - g.sevens[g.turn]) * 0.2));
    return w;
  });
  let pick = random() * weights.reduce((a, b) => a + b, 0),
    index = 0;
  while (index < weights.length - 1 && pick >= weights[index]) pick -= weights[index++];
  return pair(g.diceBag.splice(index, 1)[0]);
}
function build(g: Game, i: number, kind: Build, at: number, moves: ResourceMove[]) {
  ensure(sites(g, i, kind).includes(at), 'Здесь нельзя строить.');
  const p = g.players[i],
    phase = g.phase;
  if (phase === 'action' || phase === 'special') transfer(g, moves, i, 'bank', costs[kind]);
  if (kind === 'ship' || kind === 'road') {
    g.roads[at] = i;
    if (kind === 'ship' && g.sea) {
      g.sea.ships[at] = true;
      g.sea.built.push(at);
    }
  } else g.buildings[at] = { owner: i, city: kind === 'city' };
  g.lengths = g.players.map((_, p) => routeLength(g, p));
  g.longest = holder(g.lengths, g.longest, 5);
  if (phase === 'setupSettlement') {
    g.anchor = at;
    g.phase = 'setupRoad';
    if (g.setup >= g.players.length) {
      for (const t of g.board.vertices[at].tiles) {
        const r = g.board.tiles[t].terrain;
        if (r !== 'desert' && r !== 'gold' && r !== 'sea' && g.bank[r]) {
          p.cards[r]++;
          g.bank[r]--;
          addMove(moves, { hex: t }, i, r, 1);
        }
      }
    }
  }
  if (phase === 'setupRoad') {
    g.setup++;
    const n = g.players.length;
    if (g.setup === 2 * n) {
      g.active = g.turn = 0;
      g.phase = 'roll';
      if (g.sea) g.sea.built = [];
    } else {
      g.active = g.setup < n ? g.setup : 2 * n - 1 - g.setup;
      g.phase = 'setupSettlement';
    }
  }
  if (
    phase === 'freeRoad' &&
    (--g.free === 0 || (!sites(g, i, 'road').length && !sites(g, i, 'ship').length))
  ) {
    g.free = 0;
    g.phase = g.resume;
  }
}
function applyTurn(g: Game, i: number, c: Command, random: () => number, now: number) {
  ensure(g.players[i] && g.phase !== 'won');
  const moves: ResourceMove[] = [];
  const p = g.players[i],
    prev = g.phase,
    actor = g.active;
  let line = '';
  switch (c.type) {
    case 'requestBuild':
      ensure(g.players.length > 4 && i !== g.turn && ['roll', 'action'].includes(g.phase));
      if (!g.special.includes(i)) g.special.push(i);
      break;
    case 'embargo': {
      ensure(c.player !== i && g.players[c.player]);
      g.blocked ??= g.players.map(() => []);
      const peers = g.blocked[i];
      if (peers.includes(c.player)) g.blocked[i] = peers.filter((p) => p !== c.player);
      else peers.push(c.player);
      for (const o of g.offers) {
        if (o.by === i) delete o.answers[c.player];
        if (o.by === c.player) delete o.answers[i];
      }
      break;
    }
    case 'offer': {
      ensure(
        g.phase === 'action' &&
          total(p.cards) > 0 &&
          (total(c.give) > 0 || total(c.want) > 0) &&
          canPay(p.cards, c.give) &&
          resources.every((r) => !(c.give[r] && c.want[r])),
      );
      g.offers = g.offers.filter((o) => o.by !== i);
      g.offers.push({ by: i, id: ++g.serial, give: c.give, want: c.want, answers: {} });
      line = 'предлагает обмен';
      break;
    }
    case 'respond': {
      const o = g.offers.find((o) => o.id === c.offer);
      ensure(
        g.phase === 'action' && o && o.by !== i && (g.rush || o.by === g.turn || i === g.turn),
      );
      ensure(
        !c.accept ||
          (total(o.want) > 0 &&
            total(o.give) > 0 &&
            !g.blocked?.[i].includes(o.by) &&
            !g.blocked?.[o.by].includes(i) &&
            canPay(p.cards, o.want)),
      );
      o.answers[i] = c.accept;
      break;
    }
    case 'withdraw':
      ensure(g.offers.some((o) => o.id === c.offer && o.by === i));
      g.offers = g.offers.filter((o) => o.id !== c.offer);
      break;
    case 'deal': {
      const o = g.offers.find((o) => o.id === c.offer);
      ensure(o && g.phase === 'action');
      const peer = c.with;
      ensure(o.by === i && o.answers[peer] && (i === g.turn || peer === g.turn));
      const other = g.players[peer];
      ensure(canPay(p.cards, o.give) && canPay(other.cards, o.want));
      transfer(g, moves, i, peer, o.give);
      transfer(g, moves, peer, i, o.want);
      g.offers = g.offers.filter((a) => a !== o);
      line = 'заключает сделку с ' + other.name;
      break;
    }
    case 'gold': {
      ensure(g.phase === 'gold' && g.sea && g.sea.gold[i] > 0 && g.bank[c.resource] > 0);
      transfer(g, moves, 'bank', i, { ...hand(), [c.resource]: 1 }, g.sea.goldSources?.[i].shift());
      g.sea.gold[i]--;
      if (!g.sea.gold.some(Boolean) || !total(g.bank)) {
        g.sea.gold.fill(0);
        delete g.sea.goldSources;
        g.phase = 'action';
      }
      line = 'получает ресурс за золото';
      break;
    }
    case 'discard':
      ensure(g.phase === 'discard' && g.owed[i] > 0 && total(c.cards) === g.owed[i]);
      transfer(g, moves, i, 'bank', c.cards);
      g.owed[i] = 0;
      if (g.owed.every((n) => !n)) beginRobber(g);
      line = 'сбрасывает карты';
      break;
    default:
      ensure(i === g.active, 'Дождитесь своего хода.');
      switch (c.type) {
        case 'relocate': {
          ensure(
            g.sea && shipDestinations(g, i, c.from).includes(c.to),
            'Этот корабль нельзя переставить.',
          );
          g.roads[c.from] = -1;
          g.sea.ships[c.from] = false;
          g.roads[c.to] = i;
          g.sea.ships[c.to] = true;
          g.sea.moved = true;
          g.lengths = g.players.map((_, p) => routeLength(g, p));
          g.longest = holder(g.lengths, g.longest, 5);
          line = 'переставляет корабль';
          break;
        }
        case 'build':
          build(g, i, c.kind, c.at, moves);
          line =
            'строит ' +
            { road: 'дорогу', city: 'город', settlement: 'поселение', ship: 'корабль' }[c.kind];
          break;
        case 'roll': {
          ensure(g.phase === 'roll');
          g.dice = diceRoll(g, random);
          const sum = g.dice[0] + g.dice[1];
          g.lastSum = sum;
          g.lastRoll = { id: (g.lastRoll?.id ?? 0) + 1, at: now };
          (g.rolls ??= Array<number>(13).fill(0))[sum]++;
          g.phase = 'action';
          line = 'бросает ' + g.dice.join(' + ') + ' = ' + sum;
          if (sum === 7) {
            g.sevens[i]++;
            g.resume = 'action';
            g.owed = g.players.map((p) =>
              total(p.cards) > g.settings.discard ? Math.floor(total(p.cards) / 2) : 0,
            );
            if (g.owed.some(Boolean)) g.phase = 'discard';
            else beginRobber(g);
          } else {
            const received = payout(g, sum, moves);
            const income = received.flatMap((h, j) =>
              total(h)
                ? [
                    g.players[j].name +
                      ' (' +
                      resources
                        .filter((r) => h[r] > 0)
                        .map((r) => names[r].toLowerCase() + ' ×' + h[r])
                        .join(', ') +
                      ')',
                  ]
                : [],
            );
            if (income.length) line += ' · добыча: ' + income.join(', ');
            if (g.sea?.gold.some(Boolean)) {
              if (total(g.bank) > 0) g.phase = 'gold';
              else {
                g.sea.gold.fill(0);
                delete g.sea.goldSources;
              }
            }
          }
          break;
        }
        case 'robber':
          ensure(g.phase === 'robber' && robberSites(g, i).includes(c.at));
          if (g.sea) {
            g.sea.stealingAtSea = g.board.tiles[c.at].terrain === 'sea';
            if (g.sea.stealingAtSea) g.sea.pirate = c.at;
            else g.robber = c.at;
          } else g.robber = c.at;
          g.phase = victims(g, i).length ? 'steal' : g.resume;
          line = g.sea?.stealingAtSea ? 'перемещает пирата' : 'перемещает разбойника';
          break;
        case 'steal': {
          ensure(g.phase === 'steal' && victims(g, i).includes(c.player));
          const other = g.players[c.player];
          const pile = resources.flatMap((r) => Array<Resource>(other.cards[r]).fill(r));
          const r = pile[Math.floor(random() * pile.length)];
          other.cards[r]--;
          p.cards[r]++;
          addMove(moves, c.player, i, r, 1);
          g.phase = g.resume;
          line = 'забирает карту у ' + other.name;
          break;
        }
        case 'bank': {
          ensure(g.phase === 'action' && c.give !== c.get && g.bank[c.get] > 0);
          const n = rates(g, i)[c.give];
          transfer(g, moves, i, 'bank', { ...hand(), [c.give]: n });
          transfer(g, moves, 'bank', i, { ...hand(), [c.get]: 1 });
          line = 'торгует с банком';
          break;
        }
        case 'buy':
          ensure(['action', 'special'].includes(g.phase) && g.deck.length);
          transfer(g, moves, i, 'bank', costs.buy);
          p.fresh.push(g.deck.pop()!);
          line = 'покупает карту развития';
          break;
        case 'play': {
          ensure((g.phase === 'roll' || g.phase === 'action') && !g.used && p.dev.includes(c.card));
          g.resume = g.phase;
          if (c.card === 'plenty') {
            ensure(c.pick.length === Math.min(2, total(g.bank)) && c.pick.length > 0);
            const take = hand();
            for (const r of c.pick) take[r]++;
            transfer(g, moves, 'bank', i, take);
          }
          if (c.card === 'monopoly') {
            ensure(c.pick.length === 1);
            const r = c.pick[0];
            g.players.forEach((other, seat) => {
              if (seat !== i) {
                addMove(moves, seat, i, r, other.cards[r]);
                p.cards[r] += other.cards[r];
                other.cards[r] = 0;
              }
            });
          }
          if (c.card === 'roads') {
            g.phase = 'freeRoad';
            ensure(sites(g, i, 'road').length || sites(g, i, 'ship').length);
            g.free = 2;
          }
          if (c.card === 'knight') {
            p.knights++;
            g.army = holder(
              g.players.map((p) => p.knights),
              g.army,
              3,
            );
            beginRobber(g);
          }
          p.dev.splice(p.dev.indexOf(c.card), 1);
          g.used = true;
          line = 'играет карту «' + cardNames[c.card] + '»';
          break;
        }
        case 'skipRoads':
          ensure(g.phase === 'freeRoad');
          g.free = 0;
          g.phase = g.resume;
          break;
        case 'end':
          ensure(g.phase === 'action' || g.phase === 'special');
          g.offers = [];
          if (g.phase === 'action')
            g.special.sort(
              (a, b) =>
                ((a - i + g.players.length) % g.players.length) -
                ((b - i + g.players.length) % g.players.length),
            );
          finishTurn(g);
          break;
      }
  }
  if (line) {
    g.log.push(p.name + ' ' + line);
    if (g.log.length > 120) g.log.shift();
  }
  if (moves.length) {
    const history = g.resourceEvents ?? [];
    const id = (history.at(-1)?.id ?? 0) + 1;
    g.resourceEvents = [
      ...history.filter((e) => now - e.at < 8000).slice(-47),
      { id, at: now, action: c.type, moves },
    ];
  }
  // Drop obsolete acceptances when either hand changes.
  g.offers = g.offers.filter((o) => canPay(g.players[o.by].cards, o.give));
  for (const o of g.offers)
    for (const id of Object.keys(o.answers))
      if (o.answers[+id] && !canPay(g.players[+id].cards, o.want)) delete o.answers[+id];
  win(g);
  if (prev !== g.phase || actor !== g.active || c.type === 'end')
    g.deadline = now + (g.settings.seconds || 86400) * 1000;
}
export function shipDestinations(g: Game, i: number, from: number) {
  if (
    !g.sea ||
    g.active !== i ||
    g.phase !== 'action' ||
    g.sea.moved ||
    g.roads[from] !== i ||
    !g.sea.ships[from] ||
    g.sea.built.includes(from)
  )
    return [];
  const edge = g.board.edges[from];
  if (edge.tiles.includes(g.sea.pirate)) return [];
  const open = [edge.a, edge.b].some(
    (v) =>
      g.buildings[v]?.owner !== i &&
      !g.board.vertices[v].edges.some((e) => e !== from && g.sea!.ships[e] && g.roads[e] === i),
  );
  if (!open) return [];
  const roads = g.roads.slice();
  roads[from] = -1;
  return sites({ ...g, roads, phase: 'freeRoad' }, i, 'ship').filter((e) => e !== from);
}
export function view(g: Game, me: number) {
  const publicDeadline = g.rush?.nextRoll;
  if (g.rush && me >= 0) g = rushContext(g, me);
  const player = g.players[me];
  return {
    board: g.board,
    settings: g.settings,
    buildings: g.buildings,
    roads: g.roads,
    bank: g.bank,
    robber: g.robber,
    phase: g.phase,
    turn: g.turn,
    active: g.active,
    round: g.round,
    anchor: g.anchor,
    rolls: g.rolls ?? [],
    dice: g.dice,
    lastRoll: g.lastRoll ?? null,
    resourceEvents: visibleResourceEvents(g.resourceEvents, me),
    used: g.used,
    deadline: g.deadline,
    winner: g.winner,
    army: g.army,
    longest: g.longest,
    log: g.log,
    offers: g.offers,
    players: g.players.map((p, i) => ({
      name: p.name,
      bot: p.bot,
      color: p.color,
      points: points(g, i, i === me || g.phase === 'won'),
      count: total(p.cards),
      devCount: p.dev.length + p.fresh.length,
      knights: p.knights,
      road: g.lengths[i],
    })),
    me,
    sea: g.sea
      ? {
          ships: g.sea.ships,
          pirate: g.sea.pirate,
          gold: g.sea.gold[me] ?? 0,
          moves: Object.fromEntries(
            g.roads.flatMap((owner, j) => {
              if (owner !== me || owner < 0 || !g.sea!.ships[j]) return [];
              const dest = shipDestinations(g, me, j);
              return dest.length ? [[j, dest]] : [];
            }),
          ) as Record<number, number[]>,
        }
      : null,
    rush: g.rush
      ? {
          voted: g.rush.votes.includes(me),
          nextRobber: g.rush.nextRobber,
          nextRoll: publicDeadline!,
          moving: g.rush.pending.findIndex((p) => p === 'robber' || p === 'steal'),
        }
      : null,
    blocked: g.blocked?.[me] ?? [],
    tradingBlocked: g.players.map(
      (_, i) => g.blocked?.[i]?.includes(me) || g.blocked?.[me]?.includes(i) || false,
    ),
    cards: player?.cards ?? hand(),
    dev: player?.dev ?? [],
    fresh: player?.fresh ?? [],
    stock: stock(g, me),
    deck: g.deck.length,
    rates: rates(g, me),
    owed: g.owed[me] ?? 0,
    requested: g.special.includes(me),
    canBuy:
      g.active === me &&
      ['special', 'action'].includes(g.phase) &&
      g.deck.length > 0 &&
      canPay(player.cards, costs.buy),
    legal: {
      ship: sites(g, me, 'ship'),
      road: sites(g, me, 'road'),
      settlement: sites(g, me, 'settlement'),
      city: sites(g, me, 'city'),
      robber: g.phase === 'robber' && me === g.active ? robberSites(g, me) : [],
      victims: g.phase === 'steal' && me === g.active ? victims(g, me) : [],
    },
  };
}
export type GameView = ReturnType<typeof view>;
export function rushContext(g: Game, i: number): Game {
  const r = g.rush;
  if (!r || g.phase === 'won' || g.phase === 'discard') return g;
  return {
    ...g,
    turn: i,
    active: i,
    phase: r.pending[i] ?? 'action',
    used: r.used[i],
    free: r.free[i],
    resume: 'action',
  };
}
export function apply(g: Game, i: number, c: Command, random = Math.random, now = Date.now()) {
  ensure(g.players[i] && g.phase !== 'won');
  if (!g.rush) {
    ensure(c.type !== 'vote' && c.type !== 'rushRoll');
    applyTurn(g, i, c, random, now);
    if (g.settings.mode === 'rush' && g.phase === 'roll') {
      g.rush = {
        nextRoll: now + g.settings.interval * 1000,
        nextRobber: 0,
        votes: [],
        used: g.players.map(() => false),
        pending: g.players.map(() => null),
        free: g.players.map(() => 0),
        botCursor: 0,
        forcedUntil: 0,
      };
      g.phase = 'action';
    }
    return;
  }
  const r = g.rush,
    wait = r.pending.some((p) => p === 'robber' || p === 'steal');
  if (c.type === 'vote') {
    ensure(g.phase === 'action' && !wait && !r.votes.includes(i));
    r.votes.push(i);
    return;
  }
  if (c.type === 'rushRoll') {
    ensure(
      g.phase === 'action' && !wait && (now >= r.nextRoll || r.votes.length === g.players.length),
    );
    const owner = r.nextRobber;
    g.active = g.turn = owner;
    g.phase = 'roll';
    applyTurn(g, owner, { type: 'roll' }, random, now);
    if (g.lastSum === 7) {
      r.nextRobber = (owner + 1) % g.players.length;
      r.forcedUntil = now + 30000;
      if ((g.phase as Phase) !== 'discard' && robberSites(g, owner).length)
        r.pending[owner] = 'robber';
    }
    if ((g.phase as Phase) !== 'discard') g.phase = 'action';
    for (const p of g.players) {
      p.dev.push(...p.fresh);
      p.fresh = [];
    }
    g.round++;
    r.used.fill(false);
    r.votes = [];
    r.nextRoll = now + g.settings.interval * 1000;
    return;
  }
  if (g.phase === 'discard') {
    ensure(c.type === 'discard');
    applyTurn(g, i, c, random, now);
    if ((g.phase as Phase) !== 'discard') {
      if ((g.phase as Phase) === 'robber') r.pending[g.active] = 'robber';
      g.phase = 'action';
      r.nextRoll = now + g.settings.interval * 1000;
      r.forcedUntil = now + 30000;
    }
    return;
  }
  ensure(!['requestBuild', 'roll', 'end', 'discard'].includes(c.type));
  if (c.type === 'play' && c.card === 'knight') ensure(!wait, 'Дождитесь перемещения разбойника.');
  const local = rushContext(g, i);
  applyTurn(local, i, c, random, now);
  // Shared arrays and pools are updated by the normal rule engine. Copy back replaced
  // arrays and scalars while retaining the shared clock, robber rotation and global phase.
  const { active, turn, deadline } = g;
  Object.assign(g, local, {
    active,
    turn,
    deadline,
    phase: local.phase === 'won' ? 'won' : 'action',
  });
  r.used[i] = local.used;
  r.free[i] = local.free;
  r.pending[i] = ['robber', 'steal', 'freeRoad'].includes(local.phase) ? local.phase : null;
  if (!r.pending[i] && r.free[i] > 0 && (c.type === 'robber' || c.type === 'steal'))
    r.pending[i] = 'freeRoad';
  if (r.pending[i] === 'robber' || r.pending[i] === 'steal') r.forcedUntil = now + 30000;
  if (wait && !r.pending.some((p) => p === 'robber' || p === 'steal'))
    r.nextRoll = now + g.settings.interval * 1000;
}
