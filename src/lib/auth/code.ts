// Sign-up codes (SPEC B9, B10, B11; PLAN §2 c, e, f). A code lives in app.login_code under the
// (way, mark) of the address it was sent to; the row holds neither the address nor the code, only
// HMAC(mark key, mark + ':' + code). Checking is one statement that counts the try and reads the
// hash together, so parallel guesses still get 5 tries in all, and a right code is used up by a
// delete that only one caller can win.
//
// requestCode never reads app.account or app.account_way: a known address, an unknown one and a
// refused one get the same code and the same answer (decision e). Who the address belongs to is
// decided after the right code, by the caller (C4).
//
// The limits per network address (LIMITS.codeIp, codeCheckIp) are the route's (guardWrite); the
// limits per address and the daily stop are here, where the mark is known.

import 'server-only';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import type { Sql } from '../db';
import { LIMITS } from '../contrib/limits';
import { contactKeys, markOf, normaliseDetail, sealDetail, type ContactKeys, type SealedDetail, type Way } from './contact';
import { codeMessage } from './send/message';
import { senderFor, transportOf, waysSetUp, type CodeWay, type Env } from './send';

export const CODE_DIGITS = 6;
export const CODE_TTL_SEC = 600;
export const CODE_MAX_TRIES = 5;
export const CODE_RESEND_SEC = 60;

const DAILY_DEFAULT: Record<CodeWay, number> = { mobile: 5000, email: 20000 };
const DAILY_SETTING: Record<CodeWay, string> = { mobile: 'DESHMAP_SMS_DAILY_MAX', email: 'DESHMAP_EMAIL_DAILY_MAX' };

/** Six digits from the system's random source; leading zeros kept. */
export function newCode(): string {
  return String(randomInt(0, 10 ** CODE_DIGITS)).padStart(CODE_DIGITS, '0');
}

/**
 * What is stored of a code: keyed by its mark, so a stolen table cannot be tried code by code, and
 * bound to the sender that carried it (C16 A1), so a code the screen showed before the server was
 * switched to a real sender does not check out as a texted one. Unambiguous: a mark has no `:` and a
 * transport is a lower-case word.
 */
export function codeHash(mark: string, code: string, keys: ContactKeys, transport: string): string {
  return createHmac('sha256', keys.mark).update(`${mark}:${transport}:${code}`).digest('base64url');
}

const BANGLA_DIGITS = '০১২৩৪৫৬৭৮৯';

/** A typed code as six Latin digits: Bangla digits read as theirs, spaces and dashes dropped. Else null. */
export function normaliseCode(input: string): string | null {
  const latin = [...input].map((c) => {
    const i = BANGLA_DIGITS.indexOf(c);
    return i >= 0 ? String(i) : c;
  });
  const code = latin.join('').replace(/[\s-]/g, '');
  return new RegExp(`^\\d{${CODE_DIGITS}}$`).test(code) ? code : null;
}

/** Codes a way may send in a day in Dhaka (all addresses together); 0 stops the way. */
export function dailyMax(way: CodeWay, env: Env = process.env): number {
  const raw = env[DAILY_SETTING[way]]?.trim();
  if (raw && /^\d+$/.test(raw)) return Number(raw);
  return DAILY_DEFAULT[way];
}

export interface CodeContext {
  /** Default: the app's pool. */
  db?: Sql;
  now?: Date;
  env?: Env;
  /** Default: from env.DESHMAP_CONTACT_KEY. */
  keys?: ContactKeys;
  /** For the senders that call out (Postmark). */
  fetch?: typeof fetch;
}

export type RequestResult =
  | { ok: true; shown?: string }
  | { ok: false; why: 'not_set_up' | 'invalid' | 'failed' }
  | { ok: false; why: 'wait' | 'limited'; retryAfterSec: number }
  | { ok: false; why: 'stopped'; open: Way[] };

export type CheckResult =
  | { ok: true; sealed: SealedDetail; transport: string }
  | { ok: false; why: 'not_set_up' | 'invalid' | 'code_gone' }
  | { ok: false; why: 'wrong_code'; triesLeft: number };

// The database modules are loaded when first used, not at the top: they need DATABASE_URL at load,
// and the pure rules above are unit-tested without a database.
async function appDb(): Promise<Sql> {
  return (await import('../db')).sql;
}

function keysOf(ctx: CodeContext, env: Env): ContactKeys | null {
  if (ctx.keys) return ctx.keys;
  try {
    return contactKeys(env.DESHMAP_CONTACT_KEY);
  } catch {
    return null;
  }
}

/** A refusal inside the transaction: thrown so the transaction rolls back, caught outside it. */
class Refused {
  constructor(readonly result: RequestResult) {}
}

/** The row a new code replaces, kept to put back if its message does not go. */
interface OldCode {
  code_hash: string;
  tries: number;
  created_at: Date;
  expires_at: Date;
}

/**
 * After a send that did not go: the code before it back (or none), and the hits on the address's
 * limits and the day's count given back, in one transaction. Only this request's code is touched:
 * one asked for since is another's to keep.
 */
async function undoRequest(
  db: Sql,
  r: { way: CodeWay; mark: string; hash: string; replaced: OldCode | undefined; transport: string; now: Date },
): Promise<void> {
  const { giveBackHit } = await import('../http/rate-limit');
  await db.begin(async (t) => {
    const tx = t as unknown as Sql;
    if (r.replaced) {
      await tx`
        update app.login_code
          set code_hash = ${r.replaced.code_hash}, tries = ${r.replaced.tries} + app.login_code.tries,
              created_at = ${r.replaced.created_at}, expires_at = ${r.replaced.expires_at}
          where way = ${r.way} and mark = ${r.mark} and code_hash = ${r.hash}`;
    } else {
      await tx`delete from app.login_code where way = ${r.way} and mark = ${r.mark} and code_hash = ${r.hash}`;
    }
    for (const rule of [LIMITS.codeMark, LIMITS.codeMarkDay]) await giveBackHit({ ...rule, key: `${r.way}:${r.mark}` }, tx, r.now);
    await tx`
      update app.send_count set sent = sent - 1
      where day = (${r.now}::timestamptz at time zone 'Asia/Dhaka')::date and way = ${r.way} and transport = ${r.transport} and sent > 0`;
  });
}

/**
 * Makes a code for an address or number and sends it. The order: the way must be set up; the
 * address must be one; then in one transaction the 60 seconds (read from the row there is), the
 * limits per address, the daily stop; then the send, outside the transaction. A refusal (`wait`,
 * `limited`, `stopped`) rolls that transaction back, so it changes nothing.
 *
 * A send whose outcome is not known (the sender's time ran out after the request left) is kept as
 * a sent one: code, counts and answer. A send that fails or that the sender refuses answers
 * `failed` and changes nothing either: a
 * second transaction puts back the code this one replaced (its hash, end and 60 seconds as they
 * were; its tries plus any made in between) or, when there was none, deletes the new one, and
 * gives back the hit on both per-address limits and the one on the day's count. So the code sent
 * before keeps working and asking again needs no wait. If a newer code (asked for after 60
 * seconds) has replaced this one meanwhile, that code is left as it is; the counts are given back
 * all the same. The send is not made inside the first transaction because a provider call there
 * would hold the day's count row, which every send of the way that day takes, and a pooled
 * connection, for up to the sender's timeout.
 */
export async function requestCode(way: CodeWay, to: string, ctx: CodeContext = {}): Promise<RequestResult> {
  const env = ctx.env ?? process.env;
  const now = ctx.now ?? new Date();
  const sender = senderFor(way, env);
  const keys = keysOf(ctx, env);
  if (!sender || !keys) return { ok: false, why: 'not_set_up' };
  const normalised = normaliseDetail(way, to);
  if (!normalised) return { ok: false, why: 'invalid' };
  const db = ctx.db ?? (await appDb());
  const mark = markOf(way, normalised, keys);
  const code = newCode();
  const hash = codeHash(mark, code, keys, sender.transport);
  const max = dailyMax(way, env);

  const { rateLimit } = await import('../http/rate-limit');
  let replaced: OldCode | undefined;
  try {
    await db.begin(async (t) => {
      const tx = t as unknown as Sql;
      [replaced] = await tx<OldCode[]>`
        select code_hash, tries, created_at, expires_at from app.login_code where way = ${way} and mark = ${mark} for update`;
      const made = await tx`
        insert into app.login_code (way, mark, code_hash, tries, created_at, expires_at)
        values (${way}, ${mark}, ${hash}, 0, ${now}, ${new Date(now.getTime() + CODE_TTL_SEC * 1000)})
        on conflict (way, mark) do update
          set code_hash = excluded.code_hash, tries = 0, created_at = excluded.created_at, expires_at = excluded.expires_at
          where app.login_code.created_at <= ${new Date(now.getTime() - CODE_RESEND_SEC * 1000)}
        returning 1`;
      if (made.length === 0) {
        const [row] = await tx<{ created_at: Date }[]>`select created_at from app.login_code where way = ${way} and mark = ${mark}`;
        const waited = row ? (now.getTime() - row.created_at.getTime()) / 1000 : CODE_RESEND_SEC;
        throw new Refused({ ok: false, why: 'wait', retryAfterSec: Math.max(1, Math.ceil(CODE_RESEND_SEC - waited)) });
      }
      for (const rule of [LIMITS.codeMark, LIMITS.codeMarkDay]) {
        const limit = await rateLimit({ ...rule, key: `${way}:${mark}` }, tx, now);
        if (!limit.allowed) throw new Refused({ ok: false, why: 'limited', retryAfterSec: limit.retryAfterSec });
      }
      const counted =
        max > 0
          ? await tx`
              insert into app.send_count (day, way, transport, sent)
              values ((${now}::timestamptz at time zone 'Asia/Dhaka')::date, ${way}, ${sender.transport}, 1)
              on conflict (day, way, transport) do update set sent = app.send_count.sent + 1
                where app.send_count.sent < ${max}
              returning 1`
          : [];
      if (counted.length === 0) throw new Refused({ ok: false, why: 'stopped', open: [] });
    });
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    if (e.result.ok === false && e.result.why === 'stopped') {
      const stopped = await stoppedWays({ ...ctx, db, now, env });
      return { ok: false, why: 'stopped', open: waysSetUp(env).filter((w) => w === 'facebook' || !stopped.includes(w)) };
    }
    return e.result;
  }

  const sent = await sender.send(codeMessage(way, normalised, code, env), { env, now, fetch: ctx.fetch ?? fetch });
  if (sent.ok) return sent.shown === undefined ? { ok: true } : { ok: true, shown: sent.shown };
  // Not known (no answer in time): the message may still arrive, so its code must work. It stays,
  // counted, and the answer is a sent one's; whoever gets nothing asks again after the 60 seconds.
  if (sent.why === 'not_known') {
    await countNotKnown(db, way, sender.transport, now).catch(() => console.warn('[code] not-known count not kept'));
    return { ok: true };
  }
  await undoRequest(db, { way, mark, hash, replaced, transport: sender.transport, now });
  return { ok: false, why: 'failed' };
}

/**
 * Checks a typed code. A code in the wrong shape is not a try. A right code is used up and gives
 * the sealed detail (for an account lookup, or the join proof) and the transport that carried it
 * (the way's sender now: the code's hash is bound to it, so it is the one that sent this code); a
 * wrong one says how many tries are left; `code_gone` is no code, an ended one or one out of tries,
 * alike. A way with no sender named any more checks nothing and counts no try.
 */
export async function checkCode(way: CodeWay, to: string, typed: string, ctx: CodeContext = {}): Promise<CheckResult> {
  const env = ctx.env ?? process.env;
  const now = ctx.now ?? new Date();
  const keys = keysOf(ctx, env);
  const transport = transportOf(way, env);
  if (!keys || !transport) return { ok: false, why: 'not_set_up' };
  const normalised = normaliseDetail(way, to);
  const code = normaliseCode(typed);
  if (!normalised || !code) return { ok: false, why: 'invalid' };
  const db = ctx.db ?? (await appDb());
  const mark = markOf(way, normalised, keys);

  const [row] = await db<{ code_hash: string; tries: number }[]>`
    update app.login_code set tries = tries + 1
    where way = ${way} and mark = ${mark} and expires_at > ${now} and tries < ${CODE_MAX_TRIES}
    returning code_hash, tries`;
  if (!row) return { ok: false, why: 'code_gone' };
  const given = Buffer.from(codeHash(mark, code, keys, transport));
  const stored = Buffer.from(row.code_hash);
  if (given.length !== stored.length || !timingSafeEqual(given, stored)) {
    return { ok: false, why: 'wrong_code', triesLeft: Math.max(0, CODE_MAX_TRIES - Number(row.tries)) };
  }
  const used = await db`delete from app.login_code where way = ${way} and mark = ${mark} and code_hash = ${row.code_hash} returning 1`;
  if (used.length === 0) return { ok: false, why: 'code_gone' };
  return { ok: true, sealed: sealDetail(way, normalised, keys), transport };
}

/**
 * Sends whose outcome was not known, by way, sender and Dhaka day, for the console's sender-trouble
 * line (card C15). Kept in app.rate_limit, bucket `code:not_known`, key `<way>:<transport>`:
 * app.send_count's one number is the daily stop's count, and a console number needs no migration.
 * Those windows start at UTC midnight, so the instant is moved 6 hours on (Dhaka is UTC+6, with no
 * summer time since 2009) to make each window one Dhaka day; pruneRateLimits() drops it after.
 */
const NOT_KNOWN = { bucket: 'code:not_known', limit: Number.MAX_SAFE_INTEGER, windowSec: 86_400 } as const;
const DHAKA_AHEAD_MS = 6 * 3600_000;

async function countNotKnown(db: Sql, way: CodeWay, transport: string, now: Date): Promise<void> {
  const { rateLimit } = await import('../http/rate-limit');
  await rateLimit({ ...NOT_KNOWN, key: `${way}:${transport}` }, db, new Date(now.getTime() + DHAKA_AHEAD_MS));
}

/** How many of today's (Dhaka) sends by a way and sender had an outcome not known. */
export async function notKnownToday(way: CodeWay, transport: string, ctx: Pick<CodeContext, 'db' | 'now'> = {}): Promise<number> {
  const db = ctx.db ?? (await appDb());
  const now = ctx.now ?? new Date();
  const { hitsNow } = await import('../http/rate-limit');
  return hitsNow({ ...NOT_KNOWN, key: `${way}:${transport}` }, db, new Date(now.getTime() + DHAKA_AHEAD_MS));
}

/** The code ways whose daily stop is reached today in Dhaka, for their transport now (GET /api/auth/ways). */
export async function stoppedWays(ctx: CodeContext = {}): Promise<CodeWay[]> {
  const env = ctx.env ?? process.env;
  const now = ctx.now ?? new Date();
  const db = ctx.db ?? (await appDb());
  const stopped: CodeWay[] = [];
  for (const way of ['mobile', 'email'] as const) {
    const transport = transportOf(way, env);
    if (!transport) continue;
    const max = dailyMax(way, env);
    if (max <= 0) {
      stopped.push(way);
      continue;
    }
    const [row] = await db<{ sent: number }[]>`
      select sent from app.send_count
      where day = (${now}::timestamptz at time zone 'Asia/Dhaka')::date and way = ${way} and transport = ${transport}`;
    if (row && Number(row.sent) >= max) stopped.push(way);
  }
  return stopped;
}

/** Deletes codes a day past their end (the worker's housekeeping); the daily counts are kept. */
export async function pruneLoginCodes(db: Sql, now: Date = new Date()): Promise<number> {
  const result = await db`delete from app.login_code where expires_at < ${new Date(now.getTime() - 86_400_000)}`;
  return result.count;
}
