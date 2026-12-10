import { loadSession, onSessionAccountChange } from '../session.js';
import { loadJson, saveJson } from './storage.js';

/** Historical unscoped entries have no owner and cannot safely be assigned to an account. */
export const accountHistory = <T>(key: string, valid: (entry: T) => boolean) => {
  let owner = loadSession()?.accountId ?? null;
  const read = (): T[] => {
    if (!owner) return [];
    const entries = loadJson<T[]>(`${key}:${owner}`, []);
    return Array.isArray(entries) ? entries.filter(valid) : [];
  };

  return {
    read,
    write(entries: T[]): void {
      if (owner) saveJson(`${key}:${owner}`, entries);
    },
    subscribe(replace: (entries: T[]) => void): () => void {
      return onSessionAccountChange((accountId) => {
        if (accountId === owner) return;
        owner = accountId;
        replace(read());
      });
    },
  };
};
