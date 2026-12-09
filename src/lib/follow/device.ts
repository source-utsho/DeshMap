// The follows kept on this device (docs/SPEC.md §9: "stored on the device for visitors"). Browser
// only. localStorage under one key; every tab sees a change at once (the `storage` event), and
// React reads it with useSyncExternalStore. Storage can be missing or full (private windows, old
// phones): then follows last as long as the page, and nothing breaks.

import { EMPTY_STATE, parseState, type DeviceState } from './state';

export const STORAGE_KEY = 'dm-follow-v1';

const listeners = new Set<() => void>();
let memory: string | null = null;
let cached: { raw: string | null; state: DeviceState } | null = null;

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return memory;
  }
}

/** The device's follows. The same object while nothing changed (what useSyncExternalStore needs). */
export function readFollowState(): DeviceState {
  if (typeof window === 'undefined') return EMPTY_STATE;
  const raw = readRaw();
  if (cached && cached.raw === raw) return cached.state;
  cached = { raw, state: parseState(raw) };
  return cached.state;
}

/** Applies a change and tells every reader. Returns the new state. */
export function updateFollowState(change: (state: DeviceState) => DeviceState): DeviceState {
  const before = readFollowState();
  const after = change(before);
  if (after === before) return before;
  const raw = JSON.stringify(after);
  memory = raw;
  try {
    window.localStorage.setItem(STORAGE_KEY, raw);
  } catch {
    // Full or forbidden: kept in memory for this page.
  }
  cached = { raw: readRaw() ?? raw, state: after };
  for (const listener of listeners) listener();
  return after;
}

export function subscribeFollowState(onChange: () => void): () => void {
  listeners.add(onChange);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) onChange();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener('storage', onStorage);
  };
}

export const serverFollowState = (): DeviceState => EMPTY_STATE;
