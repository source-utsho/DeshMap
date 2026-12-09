// Session tokens: random values in signed cookies, stored only as hashes. Pure (node:crypto).

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { sessionKey, signedValue, verifySigned } from '../identity/token';

/** 32 random bytes, base64url (43 characters). */
export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

/** What the database keeps of a token: a copy of the table signs nobody in. */
export function hashToken(token: string): string {
  return createHash('sha256').update(`deshmap-token\u0000${token}`).digest('base64url');
}

/**
 * The moderation key, compared in constant time. Both sides are hashed first so the comparison
 * takes the same time whatever the lengths. An unset or short configured key never matches: the
 * console stays shut rather than opening to an empty key.
 */
export function adminKeyMatches(given: string | null | undefined, expected = process.env.DESHMAP_ADMIN_KEY): boolean {
  if (!expected || expected.length < 16 || typeof given !== 'string' || given.length === 0 || given.length > 512) return false;
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

const SESSION_PURPOSE = 'session:v1';

/** The `dm_session` cookie: the token, signed for sessions only. */
export function sessionCookieValue(token: string, key = sessionKey()): string {
  return signedValue(token, key, SESSION_PURPOSE);
}

export function readSessionCookie(value: string | null | undefined, key = sessionKey()): string | null {
  const token = verifySigned(value, key, SESSION_PURPOSE);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}
