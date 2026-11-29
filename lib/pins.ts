// Pinned chats. Stored in the same account-synced key/value store as the AI's other personal data
// (lib/store.ts): signed-in users get their pins mirrored to their Supabase account, guests keep them
// in memory only, so nothing is written to the device.
import { storeGet, storeSet } from './store';

const KEY = 'pinnedChats';
const MAX_PINS = 20;

export function loadPinned(): string[] {
  const raw = storeGet<unknown>(KEY, []);
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string').slice(0, MAX_PINS) : [];
}

/** Returns the new list (also persisted). Pinning beyond MAX_PINS drops the oldest pin. */
export function togglePinned(current: string[], id: string): string[] {
  const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id].slice(-MAX_PINS);
  storeSet(KEY, next);
  return next;
}
