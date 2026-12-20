// The anonymous device identity (docs/SPEC.md §8: "contributing without an account is allowed from a
// device-bound anonymous identity, rate-limited"). A random id in app.identity, held by the browser
// in a signed httpOnly cookie. Nothing personal is in it; reading DeshMap never creates one.
//
//   server component / page:            const id = await currentIdentity();        // null if none
//   route handler or server action:     const id = await ensureIdentity();         // creates on first use
//
// The auth session builds accounts on top of this: an account links to identities, it does not
// replace them (so a person's pending reports stay theirs after signing in).

import 'server-only';
import { cookies, headers } from 'next/headers';
import { sql as defaultSql, type Sql } from '../db';
import { clientIp, ipKey, tooManyRequests } from '../http';
import { rateLimit } from '../http/rate-limit';
import { IDENTITY_ID, newIdentityId, sessionKey, signedValue, verifySigned } from './token';

export const IDENTITY_COOKIE = 'dm_id';
const PURPOSE = 'identity:v1';
/** Chrome caps cookie lifetimes at 400 days; the cookie is renewed whenever the identity is used. */
export const IDENTITY_MAX_AGE_SEC = 400 * 24 * 60 * 60;

export interface Identity {
  identityId: string;
  createdAt: Date;
  blocked: boolean;
}

/** The identity id inside a cookie value, if the signature is ours. */
export function readIdentityCookie(value: string | null | undefined, key = sessionKey()): string | null {
  const id = verifySigned(value, key, PURPOSE);
  return id && IDENTITY_ID.test(id) ? id : null;
}

export function identityCookieValue(identityId: string, key = sessionKey()): string {
  return signedValue(identityId, key, PURPOSE);
}

function isSecure(): boolean {
  const origin = process.env.DESHMAP_ORIGIN;
  return origin ? origin.startsWith('https:') : process.env.NODE_ENV === 'production';
}

async function load(identityId: string, db: Sql): Promise<Identity | null> {
  const [row] = await db<{ identity_id: string; created_at: Date; blocked_at: Date | null }[]>`
    select identity_id, created_at, blocked_at from app.identity where identity_id = ${identityId}`;
  return row ? { identityId: row.identity_id, createdAt: row.created_at, blocked: row.blocked_at !== null } : null;
}

/** New device identities per address an hour (a household or an office shares one address). */
export const NEW_IDENTITY_RATE = { bucket: 'identity:new:ip', limit: 30, windowSec: 3600 } as const;

/** Too many new identities from one address: the route answers 429 (identityOrRefusal). */
export class IdentityLimitError extends Error {
  constructor(readonly retryAfterSec: number) {
    super('too many new identities from this address');
  }
}

/**
 * Deletes identities that never did anything (no follow, report, photo, request, push
 * subscription or session) and were last seen more than 30 days ago. For the worker.
 */
export async function pruneIdentities(db: Sql = defaultSql): Promise<number> {
  const r = await db`
    delete from app.identity i
     where i.last_seen_at < now() - interval '30 days' and i.blocked_at is null
       and not exists (select 1 from app.follow f where f.identity_id = i.identity_id)
       and not exists (select 1 from app.contribution c where c.identity_id = i.identity_id)
       and not exists (select 1 from app.media m where m.identity_id = i.identity_id)
       and not exists (select 1 from app.correction_request r where r.identity_id = i.identity_id)
       and not exists (select 1 from app.push_subscription p where p.identity_id = i.identity_id)
       and not exists (select 1 from app.push_log l where l.identity_id = i.identity_id)
       and not exists (select 1 from app.session s where s.identity_id = i.identity_id)
       and not exists (select 1 from app.moderation_log g where g.identity_id = i.identity_id)`;
  return r.count;
}

/** The visitor's identity from the request cookie, or null. Read-only: safe in server components. */
export async function currentIdentity(db: Sql = defaultSql): Promise<Identity | null> {
  const id = readIdentityCookie((await cookies()).get(IDENTITY_COOKIE)?.value);
  return id ? load(id, db) : null;
}

/** Creates a new identity row. Exported for tests and for the auth session. */
export async function createIdentity(db: Sql = defaultSql): Promise<Identity> {
  const identityId = newIdentityId();
  const [row] = await db<{ created_at: Date }[]>`insert into app.identity (identity_id) values (${identityId}) returning created_at`;
  return { identityId, createdAt: row.created_at, blocked: false };
}

/**
 * The visitor's identity, created (and the cookie set) on first use. Only in a route handler or a
 * server action: those are the places that may set cookies. Call it after the same-origin check and
 * the IP rate limit, so a flood of requests cannot fill app.identity. A blocked identity is returned
 * as such; the caller refuses the action.
 */
export async function ensureIdentity(db: Sql = defaultSql): Promise<Identity> {
  const jar = await cookies();
  const existing = readIdentityCookie(jar.get(IDENTITY_COOKIE)?.value);
  let identity = existing ? await load(existing, db) : null;
  if (identity) {
    await db`update app.identity set last_seen_at = now() where identity_id = ${identity.identityId} and last_seen_at < now() - interval '1 hour'`;
  } else {
    // A cookieless script made one row per request (review round 1, 9 Dec 2026): new identities
    // per address are limited apart from the routes' own limits.
    const limit = await rateLimit({ ...NEW_IDENTITY_RATE, key: ipKey(clientIp(await headers())) }, db);
    if (!limit.allowed) throw new IdentityLimitError(limit.retryAfterSec);
    identity = await createIdentity(db);
  }
  jar.set(IDENTITY_COOKIE, identityCookieValue(identity.identityId), {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure(),
    path: '/',
    maxAge: IDENTITY_MAX_AGE_SEC,
  });
  return identity;
}

/** ensureIdentity() for a route handler: the identity, or the 429 to answer with. */
export async function identityOrRefusal(db: Sql = defaultSql): Promise<Identity | Response> {
  try {
    return await ensureIdentity(db);
  } catch (error) {
    if (error instanceof IdentityLimitError) return tooManyRequests(error.retryAfterSec);
    throw error;
  }
}
