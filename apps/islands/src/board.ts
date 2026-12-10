export const resources = ['wood', 'brick', 'wool', 'grain', 'ore'] as const;
export type Resource = (typeof resources)[number];
export type Terrain = Resource | 'desert' | 'sea' | 'gold';
export type Hand = Record<Resource, number>;
export const hand = (n = 0): Hand => ({ wood: n, brick: n, wool: n, grain: n, ore: n });
export const names: Record<Terrain, string> = {
  wood: 'Древесина',
  brick: 'Кирпич',
  wool: 'Шерсть',
  grain: 'Зерно',
  ore: 'Руда',
  desert: 'Пустыня',
  sea: 'Море',
  gold: 'Золото',
};
export const total = (h: Hand) => resources.reduce((s, r) => s + h[r], 0);
export const pips = (n: number) => (n ? 6 - Math.abs(7 - n) : 0);
export function randomFrom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let v = Math.imul(state ^ (state >>> 15), 1 | state);
    v ^= v + Math.imul(v ^ (v >>> 7), 61 | v);
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle<T>(values: readonly T[], random: () => number): T[] {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
interface Point {
  x: number;
  y: number;
}
export interface Tile extends Point {
  island?: number;
  terrain: Terrain;
  number: number;
  vertices: number[];
  neighbors: number[];
}
export interface Vertex extends Point {
  tiles: number[];
  edges: number[];
  neighbors: number[];
}
export interface Edge {
  a: number;
  b: number;
  tiles: number[];
}
export interface Port {
  edge: number;
  kind: Resource | 'any';
}
export interface Board {
  opening?: number[][];
  seed: number;
  tiles: Tile[];
  vertices: Vertex[];
  edges: Edge[];
  ports: Port[];
}
function topology(seats: number, seed: number, extra: Point[] = []): Board {
  const rows =
    seats <= 4 ? [3, 4, 5, 4, 3] : seats <= 6 ? [3, 4, 5, 6, 5, 4, 3] : [4, 5, 6, 7, 6, 5, 4];
  const board: Board = { seed, tiles: [], vertices: [], edges: [], ports: [] };
  const vertices = new Map<string, number>(),
    edges = new Map<string, number>();
  const centers = rows.flatMap((cols, row) =>
    Array.from({ length: cols }, (_, col) => ({
      x: (col - (cols - 1) / 2) * Math.sqrt(3),
      y: (row - (rows.length - 1) / 2) * 1.5,
    })),
  );
  for (const { x, y } of [...centers, ...extra]) {
    const ti = board.tiles.length;
    const tile: Tile = { x, y, terrain: 'desert', number: 0, vertices: [], neighbors: [] };
    for (let i = 0; i < 6; i++) {
      const angle = ((60 * i - 90) * Math.PI) / 180,
        vx = x + Math.cos(angle),
        vy = y + Math.sin(angle);
      const key = Math.round(vx * 1000) + ',' + Math.round(vy * 1000);
      if (!vertices.has(key)) {
        vertices.set(key, board.vertices.length);
        board.vertices.push({ x: vx, y: vy, tiles: [], edges: [], neighbors: [] });
      }
      const vi = vertices.get(key)!;
      tile.vertices.push(vi);
      board.vertices[vi].tiles.push(ti);
    }
    tile.vertices.forEach((a, i) => {
      const b = tile.vertices[(i + 1) % 6],
        key = Math.min(a, b) + '-' + Math.max(a, b);
      if (!edges.has(key)) {
        const ei = board.edges.length;
        edges.set(key, ei);
        board.edges.push({ a, b, tiles: [] });
        board.vertices[a].edges.push(ei);
        board.vertices[b].edges.push(ei);
        board.vertices[a].neighbors.push(b);
        board.vertices[b].neighbors.push(a);
      }
      const edge = board.edges[edges.get(key)!];
      if (edge.tiles.length) {
        tile.neighbors.push(edge.tiles[0]);
        board.tiles[edge.tiles[0]].neighbors.push(ti);
      }
      edge.tiles.push(ti);
    });
    board.tiles.push(tile);
  }
  return board;
}
export function yieldAt(board: Board, vertex: number) {
  return board.vertices[vertex].tiles.reduce((v, t) => v + pips(board.tiles[t].number), 0);
}
const kindsAt = (b: Board, v: number) =>
  b.vertices[v].tiles
    .map((t) => b.tiles[t].terrain)
    .filter((t) => resources.includes(t as Resource));
// An explicit witness: two legal, mutually spaced openings per seat, each pair covering
// at least four resources. Players remain free to draft any legal positions.
export function balancedOpenings(
  board: Board,
  seats: number,
  random = randomFrom(board.seed ^ 0x349d223),
): number[][] | null {
  if (board.opening && seats <= board.opening.length)
    return board.opening.slice(0, seats).map((pair) => [...pair]);
  const weights = board.vertices.map((_, i) => yieldAt(board, i));
  const kinds = board.vertices.map((_, i) => kindsAt(board, i));
  const candidates = weights
    .map((_, i) => i)
    .filter(
      (i) =>
        weights[i] >= 8 &&
        new Set(kinds[i]).size >= 2 &&
        board.vertices[i].tiles.some(
          (j) => !board.tiles[j].island && board.tiles[j].terrain !== 'sea',
        ),
    );
  for (let attempt = 0; attempt < 48; attempt++) {
    const target = 18 + (attempt % 3);
    const ordered = shuffle(candidates, random),
      blocked = new Set<number>(),
      pairs: number[][] = [];
    for (const a of ordered) {
      if (blocked.has(a)) continue;
      const b = ordered.find(
        (b) =>
          b !== a &&
          !blocked.has(b) &&
          !board.vertices[a].neighbors.includes(b) &&
          weights[a] + weights[b] === target &&
          new Set([...kinds[a], ...kinds[b]]).size >= 4,
      );
      if (b === undefined) continue;
      pairs.push([a, b]);
      for (const i of [a, b]) {
        blocked.add(i);
        board.vertices[i].neighbors.forEach((n) => blocked.add(n));
      }
      if (pairs.length === seats) return pairs;
    }
  }
  return null;
}
export type Layout = 'random' | 'spiral';
const spiralNumbers = [5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11];
function placeSpiral(board: Board, random: () => number) {
  const rotation = Math.floor(random() * 6);
  const rotate = (ring: number[], turn: number) => ring.slice(turn).concat(ring.slice(0, turn));
  const order = [
    ...rotate([0, 3, 7, 12, 16, 17, 18, 15, 11, 6, 2, 1], 2 * rotation),
    ...rotate([4, 8, 13, 14, 10, 5], rotation),
    9,
  ];
  let token = 0;
  for (const id of order) {
    const tile = board.tiles[id];
    if (tile.terrain !== 'desert') tile.number = spiralNumbers[token++];
  }
  return board.tiles.every(
    (t) =>
      !t.number ||
      t.neighbors.every(
        (n) =>
          board.tiles[n].number !== t.number &&
          !(pips(t.number) === 5 && pips(board.tiles[n].number) === 5),
      ),
  );
}
function populate(board: Board, seats: number, random: () => number, layout: Layout): boolean {
  const counts =
    seats <= 4 ? [4, 3, 4, 4, 3, 1] : seats <= 6 ? [6, 5, 6, 6, 5, 2] : [7, 6, 7, 7, 6, 4];
  const kinds: Terrain[] = [...resources, 'desert'];
  const terrain = shuffle(
    kinds.flatMap((t, i) => Array<Terrain>(counts[i]).fill(t)),
    random,
  );
  const numbers =
    seats <= 4
      ? [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12]
      : seats <= 6
        ? [2, 2, 12, 12, ...[3, 4, 5, 6, 8, 9, 10, 11].flatMap((n) => [n, n, n])]
        : [2, 2, 12, 12, ...[3, 4, 5, 6, 8, 9, 10, 11].flatMap((n) => [n, n, n]), 3, 5, 6, 8, 10];
  board.tiles.forEach((t, i) => {
    t.terrain = terrain[i];
    t.number = 0;
  });
  if (
    board.tiles.some(
      (t) => t.terrain === 'desert' && t.neighbors.some((i) => terrain[i] === 'desert'),
    )
  )
    return false;
  if (
    board.vertices.some(
      (v) => v.tiles.length === 3 && new Set(v.tiles.map((i) => terrain[i])).size === 1,
    )
  )
    return false;
  if (layout === 'spiral' && seats === 4) {
    if (!placeSpiral(board, random)) return false;
  } else {
    const free = shuffle(
      board.tiles.filter((t) => t.terrain !== 'desert'),
      random,
    );
    // Place the most restrictive numbers first.
    for (const n of [
      ...shuffle(
        numbers.filter((n) => pips(n) === 5),
        random,
      ),
      ...shuffle(
        numbers.filter((n) => pips(n) !== 5),
        random,
      ),
    ]) {
      const t = free.find(
        (t) =>
          !t.number &&
          t.neighbors.every((i) => {
            const other = board.tiles[i].number;
            return other !== n && !(pips(n) === 5 && pips(other) === 5);
          }),
      );
      if (!t) return false;
      t.number = n;
    }
  }
  return (
    resources.every((r, i) => {
      const sum = board.tiles.reduce((n, t) => n + (t.terrain === r ? pips(t.number) : 0), 0);
      return sum / counts[i] >= 2.65 && sum / counts[i] <= 3.85;
    }) && !!balancedOpenings(board, seats)
  );
}
export function generateBoard(seed: number, seats = 4, layout: Layout = 'random'): Board {
  const group = seats <= 4 ? 4 : seats <= 6 ? 6 : 8;
  const board = topology(group, seed);
  let random = randomFrom(seed);
  // Bound the search even for adversarial seeds. The fallback keeps its verified
  // starting positions when the public replay seed is restored.
  let found = false;
  for (let attempt = 0; attempt < 2048 && !found; attempt++)
    found = populate(board, group, random, layout);
  if (!found) {
    board.seed = 132;
    random = randomFrom(132);
    for (let attempt = 0; attempt < 2048 && !found; attempt++)
      found = populate(board, group, random, layout);
    if (!found) throw Error('Не удалось построить проверенный остров.');
    board.opening = balancedOpenings(board, group)!;
    board.seed = seed;
  }
  const angle = (e: Edge) =>
    Math.atan2(
      board.vertices[e.a].y + board.vertices[e.b].y,
      board.vertices[e.a].x + board.vertices[e.b].x,
    );
  const coast = board.edges
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e.tiles.length === 1)
    .sort((a, b) => angle(a.e) - angle(b.e));
  const ports = shuffle<Port['kind']>(
    [...resources, ...Array<'any'>(group === 4 ? 4 : group === 6 ? 6 : 7).fill('any')],
    random,
  );
  const offset = Math.floor(random() * coast.length);
  board.ports = ports.map((kind, i) => ({
    kind,
    edge: coast[(offset + Math.floor((i * coast.length) / ports.length)) % coast.length].i,
  }));
  return board;
}

// A generated New Shores archipelago keeps the verified mainland draft intact. Its
// surrounding sea ring separates the home island from three independently settled islands.
export function generateSeaBoard(seed: number, seats: number, layout: Layout = 'random'): Board {
  const home = generateBoard(seed, seats, layout),
    random = randomFrom(seed ^ 0xb47c5);
  const offset = [
      [2, 0],
      [1, 1],
      [-1, 1],
      [-2, 0],
      [-1, -1],
      [1, -1],
    ],
    key = (x: number, y: number) => x + ',' + y;
  const past = new Set(
    home.tiles.map((t) => key(Math.round((t.x * 2) / Math.sqrt(3)), Math.round(t.y / 1.5))),
  );
  function ring(previous: Set<string>) {
    const outer = new Set<string>();
    for (const place of previous) {
      const [x, y] = place.split(',').map(Number);
      for (const [dx, dy] of offset) {
        const k = key(x + dx, y + dy);
        if (!past.has(k)) outer.add(k);
      }
    }
    outer.forEach((k) => past.add(k));
    return outer;
  }
  const inner = ring(new Set(past)),
    outer = ring(inner);
  const centers = (set: Set<string>) =>
    [...set]
      .map((k) => {
        const [x, y] = k.split(',').map(Number);
        return { x: (x * Math.sqrt(3)) / 2, y: y * 1.5 };
      })
      .sort((a, b) => Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x));
  const water = centers(inner),
    islands = centers(outer),
    result = topology(seats, seed, [...water, ...islands]);
  const main = home.tiles.length;
  result.tiles.forEach((t, i) => {
    t.island = 0;
    t.terrain = i < main ? home.tiles[i].terrain : 'sea';
    t.number = i < main ? home.tiles[i].number : 0;
  });
  result.ports = home.ports;
  if (home.opening) result.opening = home.opening;
  const start = Math.floor(random() * islands.length);
  const land = shuffle<Terrain>(
    ['wood', 'brick', 'wool', 'grain', 'ore', 'ore', 'brick', 'gold', 'gold'],
    random,
  );
  const numbers = shuffle(
    [
      [4, 6, 10],
      [3, 8, 9],
      [5, 9, 11],
    ],
    random,
  );
  for (let group = 0; group < 3; group++)
    for (let j = 0; j < 3; j++) {
      const position = (start + Math.floor((group * islands.length) / 3) + j) % islands.length;
      const tile = result.tiles[main + water.length + position];
      tile.terrain = land[group * 3 + j];
      tile.number = numbers[group][j];
      tile.island = group + 1;
    }
  return result;
}
