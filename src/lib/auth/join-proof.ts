// The join proof (PLAN §2 d): after a right code for an address no account has, the browser holds
// for 15 minutes a signed cookie saying which way was proved: its way, mark, mask and locked form,
// never the detail in clear. POST /api/auth/join/finish turns it into an account once a name is
// given, so no account exists without a name. Facebook's sign-in (C10) uses the same cookie.
// It also says what proved the way (C16 A1): the sender that carried the checked code, or facebook,
// so the way join/finish makes records it without guessing from the settings of the moment.
//
// Its own signature rather than identity/token verifySigned: that one refuses values over 512
// characters, and a locked email alone can be 320 bytes.

import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { sessionKey } from '../identity/token';
import { WAYS, type Way } from './contact';
import { provedBy as provedByOf } from './proved';
import { secureCookies } from './rp';

export const JOIN_COOKIE = 'dm_join';
export const JOIN_SECONDS = 900;

const PURPOSE = 'join:v1';
const MAX_LENGTH = 2048;
const MARK = /^[A-Za-z0-9_-]{43}$/;

export interface JoinProof {
  way: Way;
  mark: string;
  masked: string | null;
  locked: Uint8Array;
  /** The sender that carried the checked code, or `facebook`. Left out: read back as `screen`. */
  provedBy?: string;
}

/** A proof as read back: what proved it is always said. */
export type ReadProof = JoinProof & { provedBy: string };

interface Keyed {
  key: Buffer;
  now: Date;
}

function signature(payload: string, key: Buffer): Buffer {
  return createHmac('sha256', key).update(`${PURPOSE}\u0000${payload}`).digest();
}

/** The cookie's value: base64url of the proof with its end, a dot, its signature. */
export function joinProofValue(proof: JoinProof, { key, now }: Keyed): string {
  const body = {
    v: 1,
    p: 'proof',
    w: proof.way,
    m: proof.mark,
    k: proof.masked,
    l: Buffer.from(proof.locked).toString('base64url'),
    e: Math.floor(now.getTime() / 1000) + JOIN_SECONDS,
    ...(proof.provedBy === undefined ? {} : { t: proof.provedBy }),
  };
  const payload = Buffer.from(JSON.stringify(body)).toString('base64url');
  return `${payload}.${signature(payload, key).toString('base64url')}`;
}

/**
 * The proof in a cookie's value, or null when it is changed, signed by another key, or ended. A
 * proof signed before it carried its sender (`t`) still reads, as proved by the screen.
 */
export function readJoinProof(value: string | null | undefined, { key, now }: Keyed): ReadProof | null {
  if (!value || value.length > MAX_LENGTH) return null;
  const dot = value.indexOf('.');
  if (dot <= 0 || dot !== value.lastIndexOf('.')) return null;
  const payload = value.slice(0, dot);
  const given = Buffer.from(value.slice(dot + 1), 'base64url');
  const expected = signature(payload, key);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (body.v !== 1 || body.p !== 'proof') return null;
  if (typeof body.e !== 'number' || body.e * 1000 < now.getTime()) return null;
  if (!(WAYS as readonly unknown[]).includes(body.w) || typeof body.m !== 'string' || !MARK.test(body.m)) return null;
  if (body.k !== null && typeof body.k !== 'string') return null;
  if (typeof body.l !== 'string' || !body.l) return null;
  const provedBy = provedByOf(body.t);
  if (provedBy === null) return null;
  return { way: body.w as Way, mark: body.m, masked: body.k as string | null, locked: Buffer.from(body.l, 'base64url'), provedBy };
}

const cookieOptions = () => ({
  httpOnly: true,
  // Lax, not strict: Facebook's sign-in comes back to /auth/facebook/callback from facebook.com.
  sameSite: 'lax' as const,
  secure: secureCookies(),
  path: '/',
  maxAge: JOIN_SECONDS,
});

/** Gives this browser the proof, with what proved it (a server writes it always). Route handlers only. */
export async function setJoinProof(proof: ReadProof, now: Date = new Date()): Promise<void> {
  (await cookies()).set(JOIN_COOKIE, joinProofValue(proof, { key: sessionKey(), now }), cookieOptions());
}

/** The proof this browser holds, or null. It stays until clearJoinProof (finishing deletes it). */
export async function readJoinCookie(now: Date = new Date()): Promise<ReadProof | null> {
  return readJoinProof((await cookies()).get(JOIN_COOKIE)?.value, { key: sessionKey(), now });
}

export async function clearJoinProof(): Promise<void> {
  (await cookies()).delete({ name: JOIN_COOKIE, path: '/' });
}
