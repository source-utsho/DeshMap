// Helpers for the end-to-end tests of network step 2, sign-up (e2e/net2-*.spec.ts, run with
// E2E_NET2=1). They run in Playwright's process, beside a server that writes to the live `app`
// schema (PLAN Risks 14), so: every detail is made up at random (emails at example.com, numbers
// made at random), marks and locks use the contact key made at random for the run
// (E2E_CONTACT_KEY, playwright.config.ts), display names start with "e2e", and every spec removes
// what it made with cleanSignup. Never import this from the app.

import { createHmac, randomBytes, randomInt } from 'node:crypto';
import { readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { e2eDb } from '../../contrib/testing/e2e';
import { contactKeys, markOf, normaliseDetail, sealDetail, type ContactKeys, type Way } from '../contact';
import { hashToken, newToken, sessionCookieValue } from '../tokens';

/** The run's contact key (made at random by playwright.config.ts with E2E_NET2=1). */
export function e2eContactKeys(): ContactKeys {
  const raw = process.env.E2E_CONTACT_KEY;
  if (!raw) throw new Error('E2E_CONTACT_KEY is not set: run the network step 2 tests with E2E_NET2=1');
  return contactKeys(raw);
}

/**
 * The transport of each code way on the E2E_NET2 server (playwright.config.ts NET2_ENV), fixed
 * here rather than read from settings: the shell's own settings may name others.
 */
export const E2E_TRANSPORT = { email: 'file', mobile: 'screen' } as const;

/**
 * A code's hash as code.ts codeHash makes it (that module is server-only and cannot load here):
 * it binds the sender, `mark:transport:code` (card C16), so a code planted for another transport
 * does not check out.
 */
export function e2eCodeHash(way: keyof typeof E2E_TRANSPORT, mark: string, code: string, keys: ContactKeys = e2eContactKeys()): string {
  return createHmac('sha256', keys.mark).update(`${mark}:${E2E_TRANSPORT[way]}:${code}`).digest('base64url');
}

/** A made-up detail of a way: an email at example.com, a mobile number made at random, a Facebook id. */
export function randomDetail(way: Way): string {
  if (way === 'email') return `e2e-${randomBytes(6).toString('hex')}@example.com`;
  if (way === 'mobile') return `+8801${randomInt(3, 10)}${String(randomInt(0, 1e8)).padStart(8, '0')}`;
  return String(randomInt(1e9, 2 ** 47));
}

export interface E2eAccount {
  accountId: string;
  displayName: string;
  way: Way;
  /** The detail in its normal form (made up). */
  detail: string;
  /** The signed-in browser's cookie: context.addCookies([{ ...account.cookie, url: baseURL }]). */
  cookie: { name: 'dm_session'; value: string };
}

/**
 * A member made straight in the database, signed in: one way, an optional area, a session. For
 * specs that start from a member (the area, the account page) rather than from the sheet.
 */
export async function e2eAccount(options: { way?: Way; detail?: string; displayName?: string; areaPlaceId?: string | null } = {}): Promise<E2eAccount> {
  const way = options.way ?? 'email';
  const detail = normaliseDetail(way, options.detail ?? randomDetail(way));
  if (!detail) throw new Error('e2eAccount: not a valid detail');
  const displayName = options.displayName ?? `e2e member ${randomBytes(3).toString('hex')}`;
  if (!displayName.startsWith('e2e')) throw new Error('e2eAccount: display names of test accounts start with "e2e"');
  const sealed = sealDetail(way, detail, e2eContactKeys());
  const accountId = randomBytes(16).toString('base64url');
  const token = newToken();
  const db = e2eDb();
  await db.begin(async (tx) => {
    await tx`insert into app.account (account_id, display_name, webauthn_user_id, made_by, area_place_id)
             values (${accountId}, ${displayName}, ${randomBytes(32).toString('base64url')}, ${way}, ${options.areaPlaceId ?? null})`;
    await tx`insert into app.account_way (account_id, way, mark, locked, masked) values (${accountId}, ${way}, ${sealed.mark}, ${sealed.locked}, ${sealed.masked})`;
    await tx`insert into app.session (token_hash, account_id, expires_at) values (${hashToken(token)}, ${accountId}, now() + interval '1 day')`;
  });
  return { accountId, displayName, way, detail, cookie: { name: 'dm_session', value: sessionCookieValue(token) } };
}

/**
 * One message the `file` sender wrote (src/lib/auth/send/file.ts, card C2): one JSON file per
 * message in DESHMAP_OUTBOX_DIR, named so that names sort by time.
 */
export interface OutboxMessage {
  way: 'email' | 'mobile';
  to: string;
  subject?: string;
  text: string;
  at: string;
}

function outboxDir(): string {
  const dir = process.env.E2E_OUTBOX_DIR;
  if (!dir) throw new Error('E2E_OUTBOX_DIR is not set: run the network step 2 tests with E2E_NET2=1');
  return dir;
}

/**
 * The newest message to `to` written after `since` (ms), and the six-digit code in it. Waits for
 * it up to `timeoutMs`, since the server writes it while answering.
 */
export async function readOutbox(to: string, { since = 0, timeoutMs = 10_000 }: { since?: number; timeoutMs?: number } = {}): Promise<{ message: OutboxMessage; code: string | null }> {
  const dir = outboxDir();
  const end = Date.now() + timeoutMs;
  for (;;) {
    const names = (await readdir(dir).catch(() => [] as string[])).filter((n) => n.endsWith('.json')).sort().reverse();
    for (const name of names) {
      // The file sender creates the file and then writes it (send/file.ts), so a message another
      // test's request is writing just now can be read empty or cut short: look again next round.
      let message: OutboxMessage;
      try {
        message = JSON.parse(await readFile(join(dir, name), 'utf8')) as OutboxMessage;
      } catch {
        continue;
      }
      if (message.to === to && Date.parse(message.at) >= since) return { message, code: /\b(\d{6})\b/.exec(message.text)?.[1] ?? null };
    }
    if (Date.now() > end) throw new Error('readOutbox: no message came');
    await new Promise((r) => setTimeout(r, 200));
  }
}

/**
 * Removes what a spec made: these accounts (their ways, positions, sessions and passkeys go with
 * them), their follows, and the codes, refused marks and outbox files of these details. Only rows
 * of its own: nothing is found by a pattern another session could match.
 */
export async function cleanSignup({ accounts = [], details = [] }: { accounts?: string[]; details?: { way: Way; detail: string }[] }): Promise<void> {
  const db = e2eDb();
  const keys = e2eContactKeys();
  const marks = details.map((d) => ({ way: d.way, mark: markOf(d.way, normaliseDetail(d.way, d.detail) ?? d.detail, keys) }));
  const markValues = marks.map((m) => m.mark);
  const owners = markValues.length ? (await db<{ account_id: string }[]>`select account_id from app.account_way where mark = any(${markValues})`).map((r) => r.account_id) : [];
  const all = [...new Set([...accounts, ...owners])];
  if (all.length) {
    await db`delete from app.follow where account_id = any(${all})`;
    await db`delete from app.account where account_id = any(${all}) and display_name like 'e2e%'`;
  }
  if (markValues.length) {
    await db`delete from app.login_code where mark = any(${markValues})`;
    await db`delete from app.refused_mark where mark = any(${markValues})`;
  }
  const addresses = new Set(details.map((d) => normaliseDetail(d.way, d.detail) ?? d.detail));
  const dir = process.env.E2E_OUTBOX_DIR;
  if (dir && addresses.size) {
    for (const name of await readdir(dir).catch(() => [] as string[])) {
      if (!name.endsWith('.json')) continue;
      const path = join(dir, name);
      const message = JSON.parse(await readFile(path, 'utf8').catch(() => '{}')) as Partial<OutboxMessage>;
      if (message.to && addresses.has(message.to)) await rm(path, { force: true });
    }
  }
}
