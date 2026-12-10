import { removeKey } from './storage.js';

export const DEVICE_KEYS = {
  mic: 'mygame:call:mic',
  cam: 'mygame:call:cam',
  speaker: 'mygame:call:speaker',
} as const;

export function readCallDevice(key: string): string | undefined {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return undefined;
    // Older versions of the permissions window stored a JSON string under these same keys.
    return raw.startsWith('"') ? (JSON.parse(raw) as string) : raw;
  } catch {
    return undefined;
  }
}

export function writeCallDevice(key: string, value: string): void {
  if (!value) {
    removeKey(key);
    return;
  }
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Calls still work with storage disabled. */
  }
}
