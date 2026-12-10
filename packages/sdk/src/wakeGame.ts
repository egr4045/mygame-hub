import { config } from './config.js';

const READY_TIMEOUT_MS = 20_000;
const READY_POLL_MS = 400;

const deadlineSignal = (ms: number, signal?: AbortSignal): AbortSignal => {
  const timeout = AbortSignal.timeout(ms);
  return signal && typeof AbortSignal.any === 'function' ? AbortSignal.any([signal, timeout]) : timeout;
};

export async function wakeGame(gameId: string, signal?: AbortSignal): Promise<void> {
  try {
    await fetch(`${config.orchestratorUrl}/games/${encodeURIComponent(gameId)}/enter`, {
      method: 'POST',
      signal: deadlineSignal(25_000, signal),
    });
  } catch {
    // оркестратора нет или он не ответил — дальше решает проверка готовности
  }
}

/** Ждёт, пока по адресу игры перестанут отдавать ошибку. Кросс-ориджин не проверяем:
 *  CORS всё равно скроет статус, там полагаемся на оркестратор. */
export async function waitGameReady(url: string, timeoutMs = READY_TIMEOUT_MS, signal?: AbortSignal): Promise<boolean> {
  let target: URL;
  try { target = new URL(url, window.location.href); } catch { return true; }
  if (target.origin !== window.location.origin) return true;

  const root = `${target.origin}${target.pathname}`;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (signal?.aborted) return false;
    try {
      const res = await fetch(root, { method: 'HEAD', cache: 'no-store', signal: deadlineSignal(Math.max(1, deadline - Date.now()), signal) });
      if (res.ok) return true;
    } catch { /* сеть моргнула */ }
    if (signal?.aborted || Date.now() >= deadline) return false;
    await new Promise((r) => setTimeout(r, READY_POLL_MS));
  }
}
