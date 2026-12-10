import { freshAccessToken, mygame } from '@mygame/sdk';
import type { RoomView } from './types';

const api = import.meta.env.BASE_URL + 'api/';
const presenceInterval = 30_000;
let lastContact = 0;
let pendingPresence: Promise<void> | undefined;

export function roomLink(code: string): string {
  const url = new URL(import.meta.env.BASE_URL, location.origin);
  url.searchParams.set('join', code);
  return url.href;
}

function guestToken() {
  const key = 'twilight.guest';
  let token = localStorage.getItem(key);
  if (!token) {
    token = 'guest.' + Array.from(crypto.getRandomValues(new Uint8Array(32)), byte =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
    localStorage.setItem(key, token);
  }
  return token;
}

async function authenticated(path: string, init?: RequestInit): Promise<Response> {
  const accountToken = mygame.auth.getToken();
  const send = (token: string) => fetch(api + path, {
    ...init,
    headers: { authorization: 'Bearer ' + token, ...(init?.body ? { 'content-type': 'application/json' } : {}) },
    cache: 'no-store',
  });
  let response = await send(accountToken ?? guestToken());
  if (response.status === 401 && accountToken) {
    const refreshed = await freshAccessToken();
    if (refreshed) response = await send(refreshed);
  }
  if (response.ok) lastContact = Date.now();
  return response;
}

/** The gateway wakes a sleeping table on GET before forwarding a player's next move. */
function keepAwake(): Promise<void> {
  if (Date.now() - lastContact < presenceInterval) return Promise.resolve();
  pendingPresence ??= authenticated('presence', { signal: AbortSignal.timeout(30_000) })
    .then(() => {}).finally(() => { pendingPresence = undefined; });
  return pendingPresence;
}

export function trackTablePresence(): () => void {
  const ping = () => {
    if (document.visibilityState === 'visible') void keepAwake().catch(() => {});
  };
  ping();
  const timer = window.setInterval(ping, presenceInterval);
  document.addEventListener('visibilitychange', ping);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', ping);
  };
}

export async function requestRoom(path: string, data?: object, signal?: AbortSignal): Promise<RoomView | null> {
  let response: Response;
  try {
    if (data) await keepAwake();
    response = await authenticated('rooms' + path, {
      ...(data ? { method: 'POST', body: JSON.stringify(data) } : {}),
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error('Не удалось связаться с игровым столом. Проверьте соединение.');
  }
  if (response.status === 204) return null;
  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    throw new Error(detail?.error ?? 'Не удалось открыть стол. Попробуйте ещё раз.');
  }
  return response.json() as Promise<RoomView>;
}
