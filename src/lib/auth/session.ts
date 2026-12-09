// Signed-in browsers (docs/SPEC.md §8 "Sign-in"). The cookie `dm_session` holds a random token,
// signed (HMAC, DESHMAP_SESSION_KEY) so a forged value is turned away without a database read; the
// database holds the token's hash and the expiry, so signing out or removing an account ends the
// session everywhere.
//
//   server component:               const account = await currentAccount();        // null if signed out
//   route handler (after checks):   await startSession(accountId);  await endSession();

import 'server-only';
import { cookies } from 'next/headers';
import { sql as defaultSql, type Sql } from '../db';
import { IDENTITY_COOKIE } from '../identity';
import { secureCookies } from './rp';
import { hashToken, newToken, readSessionCookie, sessionCookieValue } from './tokens';

export const SESSION_COOKIE = 'dm_session';
/** Half a year; signing in again starts a new one. */
export const SESSION_DAYS = 180;

export interface Account {
  accountId: string;
  displayName: string;
  createdAt: string;
  blocked: boolean;
}


/** The account a session token belongs to, if the session is live. */
export async function accountOfToken(token: string, db: Sql = defaultSql): Promise<Account | null> {
  const [row] = await db<{ account_id: string; display_name: string; created_at: Date; blocked_at: Date | null }[]>`
    select a.account_id, a.display_name, a.created_at, a.blocked_at
      from app.session s join app.account a using (account_id)
     where s.token_hash = ${hashToken(token)} and s.expires_at > now()`;
  return row ? { accountId: row.account_id, displayName: row.display_name, createdAt: row.created_at.toISOString(), blocked: row.blocked_at !== null } : null;
}

/** The signed-in account of this request, or null. Read-only: safe in server components. */
export async function currentAccount(db: Sql = defaultSql): Promise<Account | null> {
  const token = readSessionCookie((await cookies()).get(SESSION_COOKIE)?.value);
  return token ? accountOfToken(token, db) : null;
}

/** Creates a session row on a device identity and returns its token (tests; startSession sets the cookie too). */
export async function createSessionRow(accountId: string, identityId: string | null, db: Sql = defaultSql): Promise<string> {
  const token = newToken();
  await db`insert into app.session (token_hash, account_id, identity_id, expires_at)
           values (${hashToken(token)}, ${accountId}, ${identityId}, now() + make_interval(days => ${SESSION_DAYS}))`;
  return token;
}

/**
 * Signs this browser in, on its device identity (from ensureIdentity(): the account builds on it).
 * Route handlers only, after the ceremony was verified.
 */
export async function startSession(accountId: string, identityId: string, db: Sql = defaultSql): Promise<void> {
  const jar = await cookies();
  // A browser that was signed in as someone else stops being so.
  const previous = readSessionCookie(jar.get(SESSION_COOKIE)?.value);
  if (previous) await db`delete from app.session where token_hash = ${hashToken(previous)}`;
  const token = await createSessionRow(accountId, identityId, db);
  jar.set(SESSION_COOKIE, sessionCookieValue(token), {
    httpOnly: true,
    sameSite: 'lax',
    secure: secureCookies(),
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

/**
 * Signs this browser out: the session row goes, and so does the device identity cookie, so a phone
 * that is passed on does not keep showing its last owner's pending items. A new anonymous identity
 * is made the next time it contributes.
 */
export async function endSession(db: Sql = defaultSql): Promise<void> {
  const jar = await cookies();
  const token = readSessionCookie(jar.get(SESSION_COOKIE)?.value);
  if (token) await db`delete from app.session where token_hash = ${hashToken(token)}`;
  jar.delete(SESSION_COOKIE);
  jar.delete(IDENTITY_COOKIE);
}

/** Deletes sessions that have ended. For the worker; nothing breaks if it never runs. */
export async function pruneSessions(db: Sql = defaultSql): Promise<number> {
  const a = await db`delete from app.session where expires_at < now()`;
  const b = await db`delete from app.admin_session where expires_at < now()`;
  const c = await db`delete from app.auth_challenge where expires_at < now()`;
  return a.count + b.count + c.count;
}
