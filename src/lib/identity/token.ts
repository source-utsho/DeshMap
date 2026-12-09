// The signed value of the identity cookie: "<id>.<signature>". Pure (node:crypto only), so it can be
// unit-tested and reused by the auth session for its own tokens.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** 16 random bytes, base64url: 22 characters, the shape app.identity.identity_id checks. */
export function newIdentityId(): string {
  return randomBytes(16).toString('base64url');
}

export const IDENTITY_ID = /^[A-Za-z0-9_-]{22}$/;

/** DESHMAP_SESSION_KEY: 64 hex characters (32 bytes). Refuses to sign with anything weaker. */
export function sessionKey(raw = process.env.DESHMAP_SESSION_KEY): Buffer {
  if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error('DESHMAP_SESSION_KEY must be set to 64 hex characters (see .env.example)');
  }
  return Buffer.from(raw, 'hex');
}

/** `purpose` keeps a signature for one use from being replayed as another (identity, session, …). */
export function sign(value: string, key: Buffer, purpose: string): string {
  return createHmac('sha256', key).update(`${purpose}\u0000${value}`).digest('base64url');
}

export function signedValue(value: string, key: Buffer, purpose: string): string {
  return `${value}.${sign(value, key, purpose)}`;
}

/** The value inside a signed cookie, or null when it was not signed with this key for this purpose. */
export function verifySigned(token: string | null | undefined, key: Buffer, purpose: string): string | null {
  if (!token || token.length > 512) return null;
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const value = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1), 'base64url');
  const expected = Buffer.from(sign(value, key, purpose), 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return value;
}
