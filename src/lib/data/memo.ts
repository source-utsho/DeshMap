// A small in-process cache for answers that are slow to compute and change only when `pub` is
// rebuilt (once a night, plus the hourly tender update, which does not touch statistics). Entries
// are keyed by `pub.build_info.built_at`, so a rebuild makes every old answer unreachable.
// memoLive is for answers the hourly update does change (the Now feed): keyed by the build, the
// last hourly load and the Dhaka day.

import 'server-only';
import { sql } from '../db';
import { feedClock } from './sections';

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

let live: { at: string; checked: number } | null = null;

/** The build and the last hourly load (`pub.load_log`), re-read at most once a minute. */
export async function pubLiveAt(): Promise<string> {
  const now = Date.now();
  if (live && now - live.checked < BUILD_CHECK_MS) return live.at;
  const [row] = await sql<{ built: string | null; loaded: string | null }[]>`
    select (select max(built_at)::text from pub.build_info) as built, (select max(finished_at)::text from pub.load_log) as loaded`;
  live = { at: `${row?.built ?? 'unknown'}/${row?.loaded ?? 'none'}`, checked: now };
  return live.at;
}

export async function memo<T>(key: string, compute: () => Promise<T>): Promise<T> {
  return remember(`${await pubBuiltAt()}|${key}`, compute);
}

/**
 * Like memo, but an answer also lasts only until the next hourly load and the end of the Dhaka day
 * (`now` decides the day, so "today" in the answer and in its key are the same).
 */
export async function memoLive<T>(key: string, compute: () => Promise<T>, now: Date = new Date()): Promise<T> {
  return remember(`live|${await pubLiveAt()}|${feedClock(now).today}|${key}`, compute);
}

function remember<T>(full: string, compute: () => Promise<T>): Promise<T> {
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
