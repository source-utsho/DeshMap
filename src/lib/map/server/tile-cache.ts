// Tiles already cut, kept in memory by their full address (layer, z/x/y, filters), the data version
// and the day, so the busy low-zoom tiles that every visitor loads are cut once. Bounded by size;
// the least recently used go first. Concurrent requests for the same tile share one cut.

import 'server-only';

const MAX_BYTES = 48 * 1024 * 1024;
const MAX_ENTRIES = 20_000;

interface Entry {
  value: Promise<Uint8Array>;
  bytes: number;
}

declare global {
  var __deshmapTileCache: { entries: Map<string, Entry>; bytes: number } | undefined;
}

function store() {
  globalThis.__deshmapTileCache ??= { entries: new Map(), bytes: 0 };
  return globalThis.__deshmapTileCache;
}

export async function cachedTile(key: string, cut: () => Promise<Uint8Array>): Promise<{ tile: Uint8Array; hit: boolean }> {
  const cache = store();
  const found = cache.entries.get(key);
  if (found) {
    cache.entries.delete(key);
    cache.entries.set(key, found);
    return { tile: await found.value, hit: true };
  }
  const value = cut();
  const entry: Entry = { value, bytes: 0 };
  cache.entries.set(key, entry);
  try {
    const tile = await value;
    entry.bytes = tile.byteLength + key.length;
    cache.bytes += entry.bytes;
    while ((cache.bytes > MAX_BYTES || cache.entries.size > MAX_ENTRIES) && cache.entries.size > 1) {
      const oldestKey = cache.entries.keys().next().value as string;
      const oldest = cache.entries.get(oldestKey)!;
      cache.entries.delete(oldestKey);
      cache.bytes -= oldest.bytes;
    }
    return { tile, hit: false };
  } catch (error) {
    // A failure (a swap of `pub` under way) is not remembered.
    if (cache.entries.get(key) === entry) cache.entries.delete(key);
    throw error;
  }
}
