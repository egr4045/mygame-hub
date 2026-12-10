export interface Session {
  accountId: string;
  displayName: string;
  /** Short human-dictatable friend code (absent on sessions minted by older servers). */
  friendCode?: string | undefined;
  accessToken: string;
  refreshToken: string;
}

const KEY = 'gamehub.session';
let memorySession: Session | null | undefined;

export const loadSession = (): Session | null => {
  if (memorySession !== undefined) return memorySession;
  try {
    const raw = localStorage.getItem(KEY);
    const session = raw ? (JSON.parse(raw) as Partial<Session> | null) : null;
    if (
      !session ||
      typeof session.accountId !== 'string' ||
      typeof session.displayName !== 'string' ||
      typeof session.accessToken !== 'string' ||
      typeof session.refreshToken !== 'string'
    )
      return null;
    return session as Session;
  } catch {
    return null;
  }
};

const listeners = new Set<(accountId: string | null) => void>();

export const onSessionAccountChange = (
  listener: (accountId: string | null) => void,
): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

let lastAccount = loadSession()?.accountId ?? null;
const notifyAccount = (accountId: string | null): void => {
  if (accountId === lastAccount) return;
  lastAccount = accountId;
  for (const listener of listeners) listener(accountId);
};

export const saveSession = (session: Session): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(session));
    memorySession = undefined;
  } catch {
    // Embedded games may have no storage access. Keep the session for this page lifetime.
    memorySession = session;
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* storage unavailable */
    }
  }
  notifyAccount(session.accountId);
};

export const clearSession = (): void => {
  try {
    localStorage.removeItem(KEY);
    memorySession = undefined;
  } catch {
    memorySession = null;
  }
  notifyAccount(null);
};
