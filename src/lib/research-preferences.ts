import { isTauri } from '@tauri-apps/api/core';
import { getDb } from './db';
import { getStore } from './store';
import { queueResearchWrite } from './research-store';

type Key = 'watchlist' | 'price_alerts';
const changes = new EventTarget();
export function onRestore(listener: () => void) {
  changes.addEventListener('restore', listener);
  return () => changes.removeEventListener('restore', listener);
}
export function notifyRestore() {
  changes.dispatchEvent(new Event('restore'));
}

// SQLite becomes authoritative on first write. Untouched keys still read legacy settings.
export async function readPreference<T>(key: Key) {
  if (isTauri()) {
    const [row] = await (await getDb()).select<{ value: string }[]>(
      'SELECT value FROM workspace_records WHERE key=$1',
      [key],
    );
    if (row) return JSON.parse(row.value) as T;
  }
  return (await getStore()).get<T>(key);
}
export function writePreference(key: Key, value: unknown) {
  return queueResearchWrite(async () => {
    if (isTauri()) {
      await (await getDb()).execute(
        'INSERT INTO workspace_records(key,value,updated_at) VALUES ($1,$2,$3) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',
        [key, JSON.stringify(value), Date.now()],
      );
    } else {
      const store = await getStore();
      await store.set(key, value);
      await store.save();
    }
  });
}
