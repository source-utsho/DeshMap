// Keeps the worker's own tables small. Nothing breaks if it never runs; they only grow.

import type { ISql } from 'postgres';
import { pruneLoginCodes } from '../../src/lib/auth/code';
import { pruneRateLimits } from '../../src/lib/http/rate-limit';

export interface HousekeepingReport {
  rateLimits: number;
  events: number;
  pushLog: number;
  seen: number;
  /** Sign-up codes a day past their end (network step 2). */
  loginCodes: number;
}

/** Events older than any digest still waiting for them (a digest waits at most a day). */
const EVENT_DAYS = 30;
/** The record of digests sent: long enough to answer "why did I get this?". */
const PUSH_LOG_DAYS = 180;
/** Items that left a target's current set (a tender closed, a contract left the window) a month ago. */
const SEEN_DAYS = 30;

export async function runHousekeeping(app: ISql, now: Date = new Date()): Promise<HousekeepingReport> {
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
  const rateLimits = await pruneRateLimits(app as Parameters<typeof pruneRateLimits>[0], now);
  const events = (await app`delete from app.follow_event where created_at < ${ago(EVENT_DAYS)}`).count;
  const pushLog = (await app`delete from app.push_log where sent_at < ${ago(PUSH_LOG_DAYS)}`).count;
  const seen = (await app`delete from app.watch_seen where seen_at < ${ago(SEEN_DAYS)}`).count;
  const loginCodes = await pruneLoginCodes(app as Parameters<typeof pruneLoginCodes>[0], now);
  return { rateLimits, events, pushLog, seen, loginCodes };
}
