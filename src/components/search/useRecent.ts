'use client';

// Recent searches as an external store (localStorage) that React reads with useSyncExternalStore:
// the server renders none (they never leave the device), the browser renders what is stored, and
// every change — here or in another tab — re-renders the list.

import { useMemo, useSyncExternalStore } from 'react';
import { addRecent, clearRecent, deviceStorage, readRecent, RECENT_KEY, removeRecent, type RecentEntry } from '@/lib/search/recent';

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === RECENT_KEY || e.key === null) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function snapshot(): string | null {
  try {
    return deviceStorage()?.getItem(RECENT_KEY) ?? null;
  } catch {
    return null;
  }
}

function changed(): void {
  for (const listener of listeners) listener();
}

/** Writes that the list on screen follows at once. */
export const recentStore = {
  add(entry: RecentEntry): void {
    addRecent(deviceStorage(), entry);
    changed();
  },
  remove(entry: RecentEntry): void {
    removeRecent(deviceStorage(), entry);
    changed();
  },
  clear(): void {
    clearRecent(deviceStorage());
    changed();
  },
};

export function useRecent(): RecentEntry[] {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  // readRecent validates what it reads; the raw string is only the change signal.
  return useMemo(() => (raw ? readRecent(deviceStorage()) : []), [raw]);
}
