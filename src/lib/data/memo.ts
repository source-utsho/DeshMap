// A small in-process cache for answers that are slow to compute and change only when `pub` is
// rebuilt (once a night, plus the hourly tender update, which does not touch statistics). Entries
// are keyed by `pub.build_info.built_at`, so a rebuild makes every old answer unreachable.

import 'server-only';
import { sql } from '../db';

const MAX_ENTRIES = 2000;
const BUILD_CHECK_MS = 60_000;

const entries = new Map<string, Promise<unknown>>();
let build: { at: string; checked: number } | null = null;

/** When `pub` was built, re-read at most once a minute. */
export async function pubBuiltAt(): Promise<string> {
  const now = Date.now();
  if (build && now - build.checked < BUILD_CHECK_MS) return build.at;
  const [row] = await sql<{ at: string | null }[]>`select built_at::text as at from pub.build_info limit 1`;
  build = { at: row?.at ?? 'unknown', checked: now };
  return build.at;
}

export async function memo<T>(key: string, compute: () => Promise<T>): Promise<T> {
  const full = `${await pubBuiltAt()}|${key}`;
  const hit = entries.get(full);
  if (hit) {
    // Most recently used last, so the oldest is the one dropped.
    entries.delete(full);
    entries.set(full, hit);
    return hit as Promise<T>;
  }
  const value = compute();
  entries.set(full, value);
  // A failure is not remembered.
  value.catch(() => entries.delete(full));
  while (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value as string);
  return value;
}
