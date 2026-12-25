// The numbers /privacy and /terms state: how long things are kept, which cookies exist, the limits a
// device meets. Taken from the code that enforces them wherever that code exports them; the rest are
// written here and held to the code by ./facts.test.ts, which reads the enforcing source. Change a
// rule there and this test fails until the page says the new rule.

import 'server-only';
import { ADMIN_COOKIE, ADMIN_SESSION_HOURS } from '../auth/admin';
import { CHALLENGE_COOKIE, CHALLENGE_SECONDS } from '../auth/challenge';
import { CODE_DIGITS, CODE_MAX_TRIES, CODE_TTL_SEC } from '../auth/code';
import { JOIN_COOKIE, JOIN_SECONDS } from '../auth/join-proof';
import type { Way } from '../auth/contact';
import { transportOf, waysSetUp, type CodeWay, type Env } from '../auth/send';
import { SESSION_COOKIE, SESSION_DAYS } from '../auth/session';
import { LIMITS } from '../contrib/limits';
import { MAX_PENDING_PER_IDENTITY } from '../contrib/rules';
import { LANG_COOKIE } from '../i18n/lang';
import { IDENTITY_COOKIE, IDENTITY_MAX_AGE_SEC } from '../identity';
import { PREVIEW_COOKIE, PREVIEW_COOKIE_MAX_AGE } from '../security/gate';
import { netSignup } from '../switches';
import { THEME_COOKIE } from '../theme';

const DAY = 86_400;

/** The day the two pages were last checked against the code (shown on them). */
export const LEGAL_CHECKED_ON = '2026-12-24';

/** What each cookie is for; the words for each are in the pages' content. */
export type CookieKey = 'preview' | 'lang' | 'theme' | 'identity' | 'session' | 'challenge' | 'join' | 'admin';

export interface CookieFact {
  key: CookieKey;
  name: string;
  /** How long the browser keeps it, in seconds. */
  maxAgeSec: number;
}

/** Every cookie DeshMap sets, in the order the page lists them. None is set by anyone else. */
export const COOKIES: readonly CookieFact[] = [
  { key: 'preview', name: PREVIEW_COOKIE, maxAgeSec: PREVIEW_COOKIE_MAX_AGE },
  // src/proxy.ts sets it for a year when ?lang= is used.
  { key: 'lang', name: LANG_COOKIE, maxAgeSec: 365 * DAY },
  // src/lib/theme themeCookie(): a year, only when a theme is chosen.
  { key: 'theme', name: THEME_COOKIE, maxAgeSec: 365 * DAY },
  { key: 'identity', name: IDENTITY_COOKIE, maxAgeSec: IDENTITY_MAX_AGE_SEC },
  { key: 'session', name: SESSION_COOKIE, maxAgeSec: SESSION_DAYS * DAY },
  { key: 'challenge', name: CHALLENGE_COOKIE, maxAgeSec: CHALLENGE_SECONDS },
  { key: 'admin', name: ADMIN_COOKIE, maxAgeSec: ADMIN_SESSION_HOURS * 3_600 },
];

/** The sign-up proof (network step 2, src/lib/auth/join-proof.ts): set only while sign-up is on. */
export const JOIN_COOKIE_FACT: CookieFact = { key: 'join', name: JOIN_COOKIE, maxAgeSec: JOIN_SECONDS };

/** The cookies /privacy lists: COOKIES, and the join proof after the passkey one while sign-up is on. */
export function cookiesListed(signup: boolean = netSignup()): readonly CookieFact[] {
  if (!signup) return COOKIES;
  const at = COOKIES.findIndex((c) => c.key === 'challenge') + 1;
  return [...COOKIES.slice(0, at), JOIN_COOKIE_FACT, ...COOKIES.slice(at)];
}

/** How long things are kept, in seconds. */
export const KEPT = {
  /** A photo uploaded but never sent (src/lib/contrib/store.ts filesToPurge: interval '1 day'). */
  unsentUploadSec: 1 * DAY,
  /** Files of photos withdrawn, rejected or taken down (filesToPurge: interval '30 days'). */
  decidedFilesSec: 30 * DAY,
  /** A device identity that never sent or followed anything, unseen (pruneIdentities: '30 days'). */
  idleIdentitySec: 30 * DAY,
  /** A sign-in on one browser (app.session). */
  sessionSec: SESSION_DAYS * DAY,
  /** The longest window a rate count is kept for (the bulk download's daily allowance). */
  rateCountSec: 1 * DAY,
  /** Encrypted backups of the database and the photos (deploy/backup.sh: KEEP_DAYS=14). */
  backupSec: 14 * DAY,
} as const;

/** The limits one device meets when it sends things. */
export const SEND_LIMITS = {
  perHour: LIMITS.contribIdentity.limit,
  perDay: LIMITS.contribIdentityDay.limit,
  waiting: MAX_PENDING_PER_IDENTITY,
} as const;

/** About how wide one map square the phone asks for is, in km (a zoom-12 tile at 23.7° N is 8.96 km). */
export const MAP_SQUARE_KM = 9;

/**
 * Every cookie fact with a name and a positive lifetime, each key once: the page renders this list
 * as it is, so a broken entry would show as an empty row.
 */
export function cookieFactsValid(cookies: readonly CookieFact[] = COOKIES): boolean {
  const keys = new Set(cookies.map((c) => c.key));
  return keys.size === cookies.length && cookies.every((c) => /^[a-z_]+$/.test(c.name) && c.maxAgeSec > 0);
}

/* ───────────── network step 2: sign-up (card C13) ───────────── */

/** A sign-in code (src/lib/auth/code.ts), as /privacy and /terms state it. */
export const CODE_FACTS = {
  digits: CODE_DIGITS,
  validSec: CODE_TTL_SEC,
  tries: CODE_MAX_TRIES,
  /** A code row is deleted a day after it ends (pruneLoginCodes); held to the code by the test. */
  keptAfterEndSec: 1 * DAY,
} as const;

/**
 * The companies that carry a code to a person, by their sender's transport word (src/lib/auth/send).
 * `file` and `screen` send nothing out of the server (tests and the private preview), so they are
 * not listed. The test holds this list to SENDERS: a new sender fails it until it is named here.
 */
export const SENDING_SERVICES: Readonly<Record<string, { name: string; way: CodeWay }>> = {
  postmark: { name: 'Postmark', way: 'email' },
  // Network step 2 card C5 (sms.net.bd).
  alphasms: { name: 'Alpha SMS', way: 'mobile' },
};

/** The senders that keep a code on the server and send nothing out. */
export const LOCAL_TRANSPORTS: readonly string[] = ['file', 'screen'];

/**
 * How a code reaches a person by one way, on this server: a company named on /privacy (`service`),
 * the preview sender that shows the code on the screen and sends nothing (`screen`), or the test
 * sender that writes it to a file on the server (`file`). /privacy states only the one in use.
 */
export type Delivery = { kind: 'service'; name: string } | { kind: 'screen' } | { kind: 'file' };

/** What /privacy says about signing up depends on: the delivery of each code way, and Facebook. */
export interface SignupSetup {
  /** null: the way is not set up, so it is not offered. */
  email: Delivery | null;
  mobile: Delivery | null;
  facebook: boolean;
}

/** The delivery a sender's transport word stands for; null for a word no sender has. */
export function deliveryOf(transport: string | undefined): Delivery | null {
  if (transport === 'screen' || transport === 'file') return { kind: transport };
  const service = transport ? SENDING_SERVICES[transport] : undefined;
  return service ? { kind: 'service', name: service.name } : null;
}

/** The setup from the ways set up and each code way's transport word (pure; see signupSetup). */
export function setupFrom(ways: readonly Way[], transports: Partial<Record<CodeWay, string | undefined>>): SignupSetup {
  const code = (way: CodeWay) => (ways.includes(way) ? deliveryOf(transports[way]) : null);
  return { email: code('email'), mobile: code('mobile'), facebook: ways.includes('facebook') };
}

/** This server's setup, from the settings the senders read (src/lib/auth/send). */
export function signupSetup(env: Env = process.env): SignupSetup {
  return setupFrom(waysSetUp(env), { email: transportOf('email', env), mobile: transportOf('mobile', env) });
}

/** The names of the companies that may carry a code by one way, in a stable order. */
export function sendingServices(way: CodeWay): string[] {
  return Object.values(SENDING_SERVICES)
    .filter((s) => s.way === way)
    .map((s) => s.name);
}

/**
 * What deleting an account does (src/lib/auth/delete.ts, PLAN §2 p; held to that code by the
 * test). /privacy#delete-account says one line for each key, in this order.
 */
export const ON_DELETE = {
  /** Gone at once. */
  deleted: ['account', 'ways', 'passkeys', 'position', 'follows', 'sessions', 'codes'],
  /** Still waiting: withdrawn, as the person could do themselves. */
  withdrawn: ['waiting'],
  /** Stays. */
  stays: ['approved', 'decisions', 'device', 'corrections', 'alerts', 'refused', 'backups'],
} as const;

export type DeletedKey = (typeof ON_DELETE.deleted)[number];
export type WithdrawnKey = (typeof ON_DELETE.withdrawn)[number];
export type StaysKey = (typeof ON_DELETE.stays)[number];

/* ───────────── network step 3: posts (card 1) ───────────── */

/**
 * What the foreign keys of migration 170 do when a member's account goes (held to it by the test).
 * On no page yet: while posts are off, /privacy and /terms do not change by a word (C70). Card 32
 * builds the member's choice on top (delete it all, or leave it up without the name), card 31 the words.
 */
export const POSTS_ON_DELETE = {
  /** Gone with the account. */
  deleted: ['likes', 'notices'],
  /** Left without it, under no name. */
  unnamed: ['posts', 'photos', 'comments'],
} as const;
