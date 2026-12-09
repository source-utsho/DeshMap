// The moderation console's own sign-in (docs/SPEC.md §8: "Admin sign-in with DESHMAP_ADMIN_KEY").
// Separate from people's accounts: its own cookie `dm_admin` (SameSite=Strict, 12 hours), its own
// table app.admin_session, and every sign-in — and every failed one — in the audit log.

import 'server-only';
import { cookies } from 'next/headers';
import { sql as defaultSql, type Sql } from '../db';
import { sessionKey, signedValue, verifySigned } from '../identity/token';
import { secureCookies } from './rp';
import { hashToken, newToken } from './tokens';

export { adminKeyMatches } from './tokens';

export const ADMIN_COOKIE = 'dm_admin';
const PURPOSE = 'admin:v1';
export const ADMIN_SESSION_HOURS = 12;

export interface Admin {
  /** The name the moderator gave at sign-in; it is what the audit log records. */
  label: string;
}

function readAdminCookie(value: string | null | undefined): string | null {
  const token = verifySigned(value, sessionKey(), PURPOSE);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

export async function adminOfToken(token: string, db: Sql = defaultSql): Promise<Admin | null> {
  const [row] = await db<{ label: string }[]>`select label from app.admin_session where token_hash = ${hashToken(token)} and expires_at > now()`;
  return row ? { label: row.label } : null;
}

/** The moderator signed in on this browser, or null. Read-only: safe in server components. */
export async function currentAdmin(db: Sql = defaultSql): Promise<Admin | null> {
  const token = readAdminCookie((await cookies()).get(ADMIN_COOKIE)?.value);
  return token ? adminOfToken(token, db) : null;
}

export async function createAdminSessionRow(label: string, db: Sql = defaultSql): Promise<string> {
  const token = newToken();
  await db`insert into app.admin_session (token_hash, label, expires_at)
           values (${hashToken(token)}, ${label}, now() + make_interval(hours => ${ADMIN_SESSION_HOURS}))`;
  return token;
}

/** Route handlers only, after the key matched. */
export async function startAdminSession(label: string, db: Sql = defaultSql): Promise<void> {
  const token = await createAdminSessionRow(label, db);
  (await cookies()).set(ADMIN_COOKIE, signedValue(token, sessionKey(), PURPOSE), {
    httpOnly: true,
    // Never sent with a request another site starts, not even a link: the console's actions cannot be forged.
    sameSite: 'strict',
    secure: secureCookies(),
    path: '/',
    maxAge: ADMIN_SESSION_HOURS * 60 * 60,
  });
}

export async function endAdminSession(db: Sql = defaultSql): Promise<Admin | null> {
  const jar = await cookies();
  const token = readAdminCookie(jar.get(ADMIN_COOKIE)?.value);
  jar.delete(ADMIN_COOKIE);
  if (!token) return null;
  const [row] = await db<{ label: string }[]>`delete from app.admin_session where token_hash = ${hashToken(token)} returning label`;
  return row ? { label: row.label } : null;
}
