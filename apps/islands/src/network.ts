import { mygame, loadSession, freshAccessToken, wakeGame, waitGameReady } from '@mygame/sdk';
import type { Snapshot, RoomAction } from '../server/rooms';
import type { Settings } from './commands';
import type { GameView } from './game';
import { observeTableTime } from './tableClock';
export const gameId = 'islands',
  gameName = 'Острова';
export const hub =
  import.meta.env.VITE_HUB_URL ||
  (import.meta.env.DEV ? 'http://' + location.hostname + ':5180' : location.origin);
if (import.meta.env.VITE_HUB_URL) mygame.configure({ hubUrl: hub });
let guest = '';
function guestToken() {
  if (!guest) {
    guest =
      sessionStorage.getItem('islands.guest') ||
      localStorage.getItem('islands.guest') ||
      'guest.' +
        Array.from(crypto.getRandomValues(new Uint8Array(32)), (v) =>
          v.toString(16).padStart(2, '0'),
        ).join('');
    localStorage.setItem('islands.guest', guest);
    sessionStorage.setItem('islands.guest', guest);
  }
  return guest;
}
export async function connect() {
  const url = new URL(location.href),
    pt = url.searchParams.get('pt');
  if (pt) {
    url.searchParams.delete('pt');
    history.replaceState(null, '', url);
    if (!(await mygame.auth.loginWithToken(pt)))
      throw new Error('Ссылка для входа устарела. Откройте игру из хаба ещё раз.');
  }
  if (loadSession()) {
    mygame.init(gameId);
    void mygame.achievements.registerCatalog([
      {
        achievementId: 'first-win',
        name: 'Хозяин острова',
        description: 'Выиграйте свою первую партию.',
        icon: '⛵',
        color: '#b65c39',
      },
    ]);
    const call = url.searchParams.get('call'),
      code = url.searchParams.get('join');
    if (call && code && call === 'game:' + gameId + ':' + code)
      void mygame.call.joinGameRoom(gameId, code);
  }
}
export class Stale extends Error {
  constructor(public state: Snapshot) {
    super('Стол обновился. Выберите действие ещё раз.');
  }
}
let lastContact = 0;
let starting: Promise<void> | undefined;
async function ensureService() {
  if (!import.meta.env.PROD || Date.now() - lastContact < 30000) return;
  starting ??= (async () => {
    const metrics = import.meta.env.BASE_URL + 'metrics';
    const probe = await fetch(metrics, {
      method: 'HEAD',
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    }).catch(() => null);
    if (!probe?.ok) {
      await wakeGame(gameId);
      if (!(await waitGameReady(metrics)))
        throw Error('Сервер стола ещё запускается. Попробуйте снова.');
    }
    lastContact = Date.now();
  })().finally(() => {
    starting = undefined;
  });
  await starting;
}
async function api<T>(path: string, body?: unknown): Promise<T> {
  await ensureService();
  const session = loadSession();
  let token = session?.accessToken ?? guestToken();
  const request = async () => {
    const sent = performance.now();
    const response = await fetch(import.meta.env.BASE_URL + 'api/rooms' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    observeTableTime(response.headers.get('x-islands-time'), sent, performance.now());
    return response;
  };
  let res = await request();
  if (res.status === 401 && session) {
    token = (await freshAccessToken()) ?? '';
    if (token) res = await request();
  }
  if (res.ok) lastContact = Date.now();
  if ([502, 503, 504].includes(res.status)) {
    lastContact = 0;
    throw Error('Сервер стола временно недоступен.');
  }
  if (res.status === 204) return null as T;
  const data = await res.json();
  if (res.status === 409 && data.state) throw new Stale(data.state);
  if (!res.ok) throw new Error(data.error || 'Не удалось связаться со столом.');
  return data as T;
}
export const create = (settings: Settings, practice: boolean) =>
  api<Snapshot>('', { settings, practice });
export const getRoom = (code: string, revision = -1) =>
  api<Snapshot | null>('/' + code + '?since=' + revision);
export const send = (code: string, revision: number, action: RoomAction) =>
  api<Snapshot>('/' + code, { revision, action });
export const replay = (code: string, frame: number) =>
  api<GameView>('/' + code + '?frame=' + frame);
