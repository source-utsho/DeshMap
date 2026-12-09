// Rendered cards kept in memory, keyed by a hash of everything the card shows: a card is drawn once
// and served again until what it says changes (a stage, a value, a rebuild that moves a place).
// Drawing is CPU work, so at most two are drawn at once and the same card is never drawn twice in
// parallel. Server only.

import 'server-only';

const MAX_ENTRIES = 300;
const MAX_PARALLEL = 2;

const done = new Map<string, Buffer>();
const pending = new Map<string, Promise<Buffer>>();
let running = 0;
const waiting: (() => void)[] = [];

async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve));
  running += 1;
  try {
    return await work();
  } finally {
    running -= 1;
    waiting.shift()?.();
  }
}

export function cachedCard(key: string): Buffer | null {
  const hit = done.get(key);
  if (!hit) return null;
  // Most recently used last, so the oldest is dropped first.
  done.delete(key);
  done.set(key, hit);
  return hit;
}

/** The card for `key`, drawn by `draw` unless it is cached or being drawn already. */
export function cardOnce(key: string, draw: () => Promise<Buffer>): Promise<Buffer> {
  const hit = cachedCard(key);
  if (hit) return Promise.resolve(hit);
  const inFlight = pending.get(key);
  if (inFlight) return inFlight;
  const p = slot(draw)
    .then((png) => {
      done.set(key, png);
      while (done.size > MAX_ENTRIES) done.delete(done.keys().next().value as string);
      return png;
    })
    .finally(() => pending.delete(key));
  pending.set(key, p);
  return p;
}
