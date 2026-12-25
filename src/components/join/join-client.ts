// The join sheet's plain logic, apart from React so it can be tested: the light checks the sheet
// makes before asking the server (the server decides again: src/lib/auth/contact.ts), the line each
// answer of the address contract shows (docs/handoff/80-net2-c4-code-join-routes.md), and one fetch
// that keeps the whole problem body (call() in src/lib/contrib/client.ts keeps only its type, and the
// sheet needs retryAfter, triesLeft and open). Ships only in the sheet's chunk.

import { formatDuration, toAsciiDigits, toDigits } from '@/lib/format';
import type { Lang } from '@/lib/i18n/lang';
import { intentOf, withIntent } from '@/lib/posts/intent';

export type Way = 'mobile' | 'email';

/** How long a sign-up toast stays (card C17 item 1): about six seconds, then it goes by itself. */
export const SAID = { duration: 6000 } as const;

export interface Problem {
  type: string;
  retryAfter?: number;
  triesLeft?: number;
  open?: Way[];
}

export type Answer<T> = { ok: true; status: number; data: T } | { ok: false; status: number; problem: Problem };

export interface Line {
  key: string;
  values?: Record<string, string | number>;
}

const MOBILE = /^(?:\+?880|0)(1[3-9]\d{8})$/;

/** The digits of a code, Bangla ones as Latin, at most six: what the code field keeps. */
export function codeFrom(input: string): string {
  return toAsciiDigits(input).replace(/\D/g, '').slice(0, 6);
}

/** The same test as normaliseMobile, so the sheet does not ask the server about "0171". */
export function looksLikeMobile(input: string): boolean {
  return MOBILE.test(toAsciiDigits(input).replace(/[\s().-]/g, ''));
}

export function looksLikeEmail(input: string): boolean {
  return /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(input.trim());
}

/** The address as the "code sent" line names it: a number the local way (01…), an email as typed. */
export function whereOf(way: Way, to: string, lang: Lang): string {
  if (way === 'email') return to.trim();
  const match = MOBILE.exec(toAsciiDigits(to).replace(/[\s().-]/g, ''));
  return toDigits(match ? `0${match[1]}` : to.trim(), lang);
}

/** "45 seconds", "2 minutes", "2 hours": a wait in its unit, rounded up so nobody comes back too early. */
export function roundedWait(seconds: number, lang: Lang): string {
  const s = Math.max(1, Math.ceil(seconds));
  const rounded = s < 60 ? s : s <= 3600 ? Math.ceil(s / 60) * 60 : Math.ceil(s / 3600) * 3600;
  return formatDuration(rounded, lang);
}

/** What the callback (src/app/auth/facebook/callback) says in the `#join=` fragment (handoff 86). */
const BACKS = ['name', 'done', 'no', 'retry', 'refused', 'taken', 'too_many', 'limited'] as const;

export type Back = (typeof BACKS)[number] | 'open';

/** The `#join=` fragment a return from Facebook carries (PLAN §2 j, card C10b); "open" for any other value. */
export function backOf(hash: string): Back | null {
  if (!hash.startsWith('#join=')) return null;
  const value = hash.slice('#join='.length);
  return (BACKS as readonly string[]).includes(value) ? (value as Back) : 'open';
}

/**
 * The one plain line the ways step shows for a way back from Facebook that is not a step of its
 * own (B5: "no" is a line on the sheet, not an error page). `name` and `done` are steps; a tap or
 * an unknown fragment has no line.
 */
export function backLine(back: Back | null): Line | null {
  switch (back) {
    case 'no':
      return { key: 'join.facebook.no' };
    case 'retry':
      return { key: 'join.facebook.retry' };
    case 'refused':
      return { key: 'join.facebook.refused' };
    case 'taken':
      return { key: 'join.facebook.taken' };
    case 'too_many':
      return { key: 'join.facebook.too.many' };
    case 'limited':
      return { key: 'join.facebook.limited' };
    default:
      return null;
  }
}

/** The line for an answer of POST /api/auth/facebook/start that is not Facebook's address (404 hides the button instead). */
export function facebookStartLine(problem: Problem, lang: Lang): Line {
  if (problem.type === 'offline') return { key: 'join.offline' };
  if (problem.type === 'network') return { key: 'join.network' };
  if (problem.type === 'rate_limited') return { key: 'join.rate.limited', values: { time: roundedWait(problem.retryAfter ?? 60, lang) } };
  return { key: 'join.facebook.retry' };
}

/**
 * The screens to ask Facebook to bring the person back to, best first: this one with its query, its
 * path alone, the map. The start address refuses a query it cannot be sure of (`bad_return`), and
 * then the next is asked; the fragment is never sent (the callback adds its own). What was tapped
 * (`?do=…`, network step 3) is kept where only the rest of the query is refused: without it, a page
 * with no Join button of its own would not know the way back, and a new account not its name step.
 */
export function returnCandidates(pathname: string, search: string): string[] {
  const intent = intentOf(search);
  return [...new Set([pathname + search, ...(intent ? [pathname + withIntent('', intent)] : []), pathname, '/'])];
}

/**
 * The line an answer shows. `stopped`, `not_set_up` and the good answers are not lines: the sheet
 * changes step for them. A send answer is the same for a known and an unknown address (B10).
 */
export function lineFor(step: 'send' | 'check' | 'finish' | 'passkey', problem: Problem, way: Way, lang: Lang): Line {
  const wait = problem.retryAfter ?? 60;
  switch (problem.type) {
    case 'offline':
      return { key: 'join.offline' };
    case 'network':
      return { key: 'join.network' };
    case 'rate_limited':
      return { key: 'join.rate.limited', values: { time: roundedWait(wait, lang) } };
    case 'refused':
      return { key: 'join.refused' };
  }
  // `forbidden` and `not_own_page` (a 403 for a request not from DeshMap's own page) fall through to
  // the plain try-again line: the address itself was not refused, so "cannot be used" would be false.
  if (step === 'send') {
    if (problem.type === 'invalid') return { key: way === 'mobile' ? 'join.mobile.invalid' : 'join.email.invalid' };
    if (problem.type === 'wait') return { key: 'join.code.wait', values: { n: Math.max(1, Math.ceil(wait)) } };
    if (problem.type === 'limited') return { key: 'join.send.limited', values: { time: roundedWait(wait, lang) } };
    if (problem.type === 'failed') return { key: 'join.send.failed' };
  }
  if (step === 'check') {
    if (problem.type === 'wrong_code') {
      const left = problem.triesLeft ?? 0;
      return left > 0 ? { key: 'join.code.wrong', values: { n: left } } : { key: 'join.code.wrong.last' };
    }
    if (problem.type === 'code_gone') return { key: 'join.code.gone' };
    if (problem.type === 'invalid') return { key: 'join.code.invalid' };
  }
  if (step === 'finish') {
    if (problem.type === 'name_empty') return { key: 'join.name.empty' };
    if (problem.type === 'name_too_short') return { key: 'join.name.short' };
    if (problem.type === 'name_too_long') return { key: 'join.name.long' };
    if (problem.type === 'name_reserved') return { key: 'join.name.reserved' };
    if (problem.type === 'no_proof') return { key: 'join.name.no.proof' };
  }
  if (step === 'passkey' && problem.type === 'unknown_passkey') return { key: 'join.passkey.unknown' };
  return { key: 'join.try.again' };
}

/**
 * What a sign-in with a passkey failed on, from what the browser threw: the person closed its prompt
 * (NotAllowedError; AbortError when the page stopped it), or something else.
 */
export function passkeyProblem(error: unknown): Problem {
  const name = error && typeof error === 'object' && 'name' in error ? String((error as { name: unknown }).name) : '';
  return { type: name === 'NotAllowedError' || name === 'AbortError' ? 'cancelled' : 'failed' };
}

/**
 * The line for a passkey sign-in that did not work. /api/auth/login/verify answers 400
 * `unknown_passkey` for a passkey DeshMap does not hold, `expired` when the challenge is gone and
 * `not_verified` for a signature that does not check out. A prompt that ended (the phone holds no
 * passkey for this site and ends it at once, or the person closed it: the browser cannot tell them
 * apart) gets one neutral line, so the tap does not look dead (C15 item 43). It says nothing about
 * any account, and names only the code ways set up on this server (`ways`, GET /api/auth/ways).
 */
export function passkeyLine(problem: Problem, lang: Lang, ways: readonly string[] = []): Line | null {
  if (problem.type === 'cancelled') {
    const mobile = ways.includes('mobile');
    const email = ways.includes('email');
    return { key: mobile && email ? 'join.passkey.not.finished' : mobile ? 'join.passkey.not.finished.mobile' : email ? 'join.passkey.not.finished.email' : 'join.passkey.not.finished.none' };
  }
  return lineFor('passkey', problem, 'email', lang);
}

/** One address however it is typed: a number as 01XXXXXXXXX, an email trimmed and in small letters. */
export function addressKey(way: Way, to: string): string {
  if (way === 'email') return `email:${to.trim().toLowerCase()}`;
  const match = MOBILE.exec(toAsciiDigits(to).replace(/[\s().-]/g, ''));
  return `mobile:${match ? `0${match[1]}` : to.trim()}`;
}

/** A code lives 10 minutes (SPEC §5 "Code sent"); a preview code is not shown again after that. */
const CODE_LIVES_MS = 10 * 60_000;

/** The preview codes shown in this sheet, by address. Held in memory only: never in storage. */
export type KeptCodes = Map<string, { code: string; until: number }>;

/** Keeps the code the preview sender showed for an address, so a "wait" answer can show it again. */
export function keepShown(kept: KeptCodes, address: string, shown: string | undefined, now: number): void {
  if (shown) kept.set(address, { code: shown, until: now + CODE_LIVES_MS });
}

/** The code shown for this address while it still lives; else undefined. */
export function shownFor(kept: KeptCodes, address: string, now: number): string | undefined {
  const entry = kept.get(address);
  if (!entry) return undefined;
  if (now >= entry.until) {
    kept.delete(address);
    return undefined;
  }
  return entry.code;
}

type WaysKey = 'mobile.email.facebook' | 'mobile.email' | 'mobile.facebook' | 'email.facebook' | 'mobile' | 'email' | 'facebook';
const UNDER = {
  'mobile.email.facebook': 'join.under',
  'mobile.email': 'join.under.no.facebook',
  'mobile.facebook': 'join.under.mobile.facebook',
  'email.facebook': 'join.under.email.facebook',
  mobile: 'join.under.mobile',
  email: 'join.under.email',
  facebook: 'join.under.facebook',
} as const satisfies Record<WaysKey, string>;
const PROMISE = {
  'mobile.email.facebook': 'join.promise',
  'mobile.email': 'join.promise.no.facebook',
  'mobile.facebook': 'join.promise.mobile.facebook',
  'email.facebook': 'join.promise.email.facebook',
  mobile: 'join.promise.mobile',
  email: 'join.promise.email',
  facebook: 'join.promise.facebook',
} as const satisfies Record<WaysKey, string>;
/** "Joined before? The same … signs you in" (card C17 item 12): the sheet is also the way back in. */
const RETURNING = {
  'mobile.email.facebook': 'join.returning',
  'mobile.email': 'join.returning.no.facebook',
  'mobile.facebook': 'join.returning.mobile.facebook',
  'email.facebook': 'join.returning.email.facebook',
  mobile: 'join.returning.mobile',
  email: 'join.returning.email',
  facebook: 'join.returning.facebook',
} as const satisfies Record<WaysKey, string>;

type Words = { under: (typeof UNDER)[WaysKey]; promise: (typeof PROMISE)[WaysKey]; returning: (typeof RETURNING)[WaysKey] };

/**
 * The line under the title, the returning member's line and the promise, naming only the ways set
 * up on this server (from GET /api/auth/ways), in the spec's order. No way at all: nothing to say.
 */
export function waysWords(ways: readonly string[]): Words | { under: null; promise: null; returning: null } {
  const key = (['mobile', 'email', 'facebook'] as const).filter((w) => ways.includes(w)).join('.') as WaysKey | '';
  return key ? { under: UNDER[key], promise: PROMISE[key], returning: RETURNING[key] } : { under: null, promise: null, returning: null };
}

/** A JSON request to an auth address. POST by default; GET without a body. */
export async function post<T = unknown>(url: string, body?: unknown, method: 'POST' | 'GET' = 'POST'): Promise<Answer<T>> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, status: 0, problem: { type: 'offline' } };
  try {
    const response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (response.ok) return { ok: true, status: response.status, data: (await response.json()) as T };
    let problem: Problem | null = null;
    try {
      const parsed = (await response.json()) as Partial<Problem>;
      if (typeof parsed.type === 'string') problem = parsed as Problem;
    } catch {
      // not JSON
    }
    problem ??= { type: response.status === 429 ? 'rate_limited' : `http_${response.status}` };
    const header = Number(response.headers.get('retry-after'));
    if (problem.retryAfter === undefined && Number.isFinite(header) && header > 0) problem = { ...problem, retryAfter: header };
    return { ok: false, status: response.status, problem };
  } catch {
    return { ok: false, status: 0, problem: { type: 'network' } };
  }
}
