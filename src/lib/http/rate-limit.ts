// Fixed-window rate limits kept in Postgres (app.rate_limit, db/migrations/010_app_base.sql), so
// every server process sees the same counts and a restart forgets nothing. One upsert per hit.
//
//   const limit = await rateLimit({ bucket: 'contrib:ip', key: ipKey(clientIp(request.headers)), limit: 20, windowSec: 3600 });
//   if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);
//
// Keys are stored as keyed hashes, never as the IP address or identity itself.

import { createHmac } from 'node:crypto';
import { hmacSecret } from '../security/hmac-secret';
import { sql as defaultSql, type Sql } from '../db';

export interface RateLimitRule {
  /** What is being limited, e.g. "contrib:ip", "contrib:identity", "api:ip". Bucket names are listed in docs/ARCHITECTURE.md. */
  bucket: string;
  /** Who: an ipKey(), an identity id … */
  key: string;
  /** Hits allowed per window. */
  limit: number;
  windowSec: number;
  /** What this hit costs (default 1): a download counts its megabytes. */
  cost?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  /** Hits counted in this window, this one included. */
  hits: number;
  remaining: number;
  resetAt: Date;
  /** Seconds until the window ends (0 when allowed). */
  retryAfterSec: number;
}

function hashKey(bucket: string, key: string): string {
  const secret = hmacSecret();
  return createHmac('sha256', secret).update(`rate:${bucket}:${key}`).digest('base64url').slice(0, 32);
}

/** The window an instant falls in: windows are aligned to the epoch, so all processes agree. */
export function windowStart(now: Date, windowSec: number): Date {
  const ms = windowSec * 1000;
  return new Date(Math.floor(now.getTime() / ms) * ms);
}

/**
 * Browser tests only: count in this process instead of app.rate_limit, so that a test server on a
 * read-only database still answers (docs/ARCHITECTURE.md "Browser tests never write to the live
 * database"). Both switches, never one: DESHMAP_E2E=1 is never set on the live site.
 */
export function rateLimitInMemory(env: Record<string, string | undefined> = process.env): boolean {
  return env.DESHMAP_E2E?.trim() === '1' && env.DESHMAP_RATE_LIMIT?.trim() === 'memory';
}

/** bucket, key and window start → hits; the same windows as the table. */
const memoryHits = new Map<string, number>();
let memoryTold = false;

function memorySlot(rule: Pick<RateLimitRule, 'bucket' | 'key' | 'windowSec'>, now: Date): string {
  if (!memoryTold) {
    memoryTold = true;
    console.warn('rate limit: in memory (e2e)');
  }
  return JSON.stringify([rule.bucket, rule.key, windowStart(now, rule.windowSec).getTime()]);
}

export async function rateLimit(rule: RateLimitRule, db: Sql = defaultSql, now: Date = new Date()): Promise<RateLimitResult> {
  if (!(rule.limit > 0) || !(rule.windowSec > 0)) throw new Error('rateLimit: limit and windowSec must be positive');
  const start = windowStart(now, rule.windowSec);
  const resetAt = new Date(start.getTime() + rule.windowSec * 1000);
  const cost = Math.max(1, Math.ceil(rule.cost ?? 1));
  if (rateLimitInMemory()) {
    const slot = memorySlot(rule, now);
    const hits = (memoryHits.get(slot) ?? 0) + cost;
    memoryHits.set(slot, hits);
    const allowed = hits <= rule.limit;
    return {
      allowed,
      hits,
      remaining: Math.max(0, rule.limit - hits),
      resetAt,
      retryAfterSec: allowed ? 0 : Math.max(1, Math.ceil((resetAt.getTime() - now.getTime()) / 1000)),
    };
  }
  const [row] = await db<{ hits: number }[]>`
    insert into app.rate_limit (bucket, key_hash, window_start, window_sec, hits)
    values (${rule.bucket}, ${hashKey(rule.bucket, rule.key)}, ${start}, ${rule.windowSec}, ${cost})
    on conflict (bucket, key_hash, window_start)
      do update set hits = app.rate_limit.hits + ${cost}
    returning hits`;
  const hits = Number(row.hits);
  const allowed = hits <= rule.limit;
  return {
    allowed,
    hits,
    remaining: Math.max(0, rule.limit - hits),
    resetAt,
    retryAfterSec: allowed ? 0 : Math.max(1, Math.ceil((resetAt.getTime() - now.getTime()) / 1000)),
  };
}

/**
 * Takes back a hit rateLimit counted for an action that then did not happen (a code whose message
 * did not go). Pass the same rule and instant as the hit, so it lands in the same window. Never
 * below 0.
 */
export async function giveBackHit(rule: RateLimitRule, db: Sql = defaultSql, now: Date = new Date()): Promise<void> {
  const cost = Math.max(1, Math.ceil(rule.cost ?? 1));
  if (rateLimitInMemory()) {
    const slot = memorySlot(rule, now);
    const hits = memoryHits.get(slot);
    if (hits !== undefined) memoryHits.set(slot, Math.max(0, hits - cost));
    return;
  }
  await db`
    update app.rate_limit set hits = greatest(0, hits - ${cost})
    where bucket = ${rule.bucket} and key_hash = ${hashKey(rule.bucket, rule.key)} and window_start = ${windowStart(now, rule.windowSec)}`;
}

/** The hits counted so far in the window `now` falls in, 0 when none: to show a count, not to limit. */
export async function hitsNow(rule: Pick<RateLimitRule, 'bucket' | 'key' | 'windowSec'>, db: Sql = defaultSql, now: Date = new Date()): Promise<number> {
  if (rateLimitInMemory()) return memoryHits.get(memorySlot(rule, now)) ?? 0;
  const [row] = await db<{ hits: number }[]>`
    select hits from app.rate_limit
    where bucket = ${rule.bucket} and key_hash = ${hashKey(rule.bucket, rule.key)} and window_start = ${windowStart(now, rule.windowSec)}`;
  return row ? Number(row.hits) : 0;
}

/** Deletes windows that have ended. The worker runs it; nothing breaks if it never does, the table only grows. */
export async function pruneRateLimits(db: Sql = defaultSql, now: Date = new Date()): Promise<number> {
  const result = await db`delete from app.rate_limit where window_start + make_interval(secs => window_sec) < ${now}`;
  return result.count;
}
