// A member's email address, mobile number, Facebook identity and position, as DeshMap keeps them
// (docs/specs/network-2-sign-up/PLAN.md §2 a; SPEC B21, B32): never in clear. Beside each detail
// it keeps a keyed mark (HMAC: finds the account at sign-in, cannot be turned back into the detail)
// and a locked form (AES-256-GCM: opens only with DESHMAP_CONTACT_KEY, which is not in the
// database), so a copy of the database alone shows nobody's email, number or position.
//
// Pure (node:crypto only), like ./tokens, so the e2e helpers can make marks too. Server code only:
// nothing in the browser may import it.

import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';

export const WAYS = ['email', 'mobile', 'facebook'] as const;
export type Way = (typeof WAYS)[number];
/** What a locked value is: the kind is bound to it, so a locked email never opens as a number. */
export type LockKind = Way | 'position';

/**
 * The first byte of every locked value. A second secret would be version 2, and a script would
 * unlock each row with the old key and write mark and locked form under the new one (not built).
 */
export const KEY_VERSION = 1;

export interface ContactKeys {
  version: number;
  /** HMAC key of the marks (and of the stored codes, src/lib/auth/code.ts). */
  mark: Buffer;
  /** AES-256-GCM key of the locked values. */
  lock: Buffer;
}

const NONCE_BYTES = 12;
const TAG_BYTES = 16;
/** app.account_way.locked holds 30 to 320 bytes: 29 of them are version, nonce and tag. */
const MAX_PLAIN_BYTES = 320 - 1 - NONCE_BYTES - TAG_BYTES;

/**
 * DESHMAP_CONTACT_KEY (64 hex characters) and the two keys made from it with HKDF-SHA256. One
 * secret to back up, two keys that never meet: a mark says nothing about the lock key.
 */
export function contactKeys(...given: [raw?: string | undefined]): ContactKeys {
  // Only a call with no argument reads the server's settings. A caller that passes the key of the
  // settings it was asked about, and has none, must hear "none": a default parameter would have
  // answered from this process's settings instead (25 Dec 2026: three tests went red, and
  // `waysSetUp(env)` listed ways for settings without a key, once the live key was in the shell).
  const raw = given.length ? given[0] : process.env.DESHMAP_CONTACT_KEY;
  if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error('DESHMAP_CONTACT_KEY must be set to 64 hex characters (see .env.example)');
  }
  const secret = Buffer.from(raw, 'hex');
  const derive = (info: string) => Buffer.from(hkdfSync('sha256', secret, 'deshmap-contact', info, 32));
  return { version: KEY_VERSION, mark: derive(`mark:v${KEY_VERSION}`), lock: derive(`lock:v${KEY_VERSION}`) };
}

/* ───────────── normal forms ───────────── */

/**
 * An email address as it is marked and locked: trimmed, lower-cased, then NFC (lower-casing can
 * leave a string out of NFC, so NFC comes last and a second pass changes nothing). Dots and
 * plus-tags stay (PLAN Risks 18). Null for what is not an address, or one longer than 254 bytes.
 * International domain names are not folded to punycode, so "bücher.example" and its xn-- form
 * would be two marks: accepted for now.
 */
export function normaliseEmail(input: string): string | null {
  const email = input.trim().toLowerCase().normalize('NFC');
  if (Buffer.byteLength(email) > 254) return null;
  const at = email.indexOf('@');
  if (at < 1 || at !== email.lastIndexOf('@')) return null;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.length > 64 || /[\s\p{C}]/u.test(email)) return null;
  // A domain of at least two labels, none empty: "example.com", not "b" or "a..b".
  if (!/^[^.@]+(\.[^.@]+)+$/.test(domain)) return null;
  return email;
}

const BANGLA_DIGITS = /[০-৯]/g;

/**
 * A Bangladesh mobile number as +8801XXXXXXXXX. Accepted as 01XXXXXXXXX, 8801…, +8801…, in Bangla
 * or Latin digits, with spaces, dashes, dots or brackets between them; the operator digit is 3 to 9.
 * Null for anything else (numbers outside Bangladesh are out of this step).
 */
export function normaliseMobile(input: string): string | null {
  const digits = input.replace(BANGLA_DIGITS, (d) => String(d.charCodeAt(0) - 0x09e6)).replace(/[\s().-]/g, '');
  // "1712345678" alone (no 0, no 880) is not a way people write a number here.
  const m = /^(?:\+?880|0)(1[3-9]\d{8})$/.exec(digits);
  return m ? `+880${m[1]}` : null;
}

/**
 * Facebook's app-scoped user id, as Facebook gives it: digits only, no leading zero (real ids have
 * none, and "0123" beside "123" would be two marks for one person).
 */
export function normaliseFacebookId(input: string): string | null {
  return /^[1-9]\d{0,63}$/.test(input) ? input : null;
}

export function normaliseDetail(way: Way, input: string): string | null {
  if (way === 'email') return normaliseEmail(input);
  if (way === 'mobile') return normaliseMobile(input);
  return normaliseFacebookId(input);
}

/* ───────────── masks ───────────── */

/** "r•••@gmail.com": the first letter and the domain, at most 80 characters. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  const first = [...email.slice(0, at)][0] ?? '';
  let domain = email.slice(at + 1);
  const room = 80 - [...first].length - 4;
  if ([...domain].length > room) domain = `…${[...domain].slice(-(room - 1)).join('')}`;
  return `${first}•••@${domain}`;
}

/** "01•••••••89": what the account page shows of +8801712345689. */
export function maskMobile(mobile: string): string {
  return `01•••••••${mobile.slice(-2)}`;
}

/* ───────────── marks and locks ───────────── */

/** HMAC-SHA256(mark key, way + ':' + normalised detail), base64url: 43 characters. */
export function markOf(way: Way, normalised: string, keys: ContactKeys = contactKeys()): string {
  return createHmac('sha256', keys.mark).update(`${way}:${normalised}`).digest('base64url');
}

function associatedData(version: number, kind: LockKind): Buffer {
  return Buffer.from(`deshmap-lock:v${version}:${kind}`);
}

/** The locked form: key-version byte, a fresh 96-bit nonce, the ciphertext and the 128-bit tag. */
export function lock(kind: LockKind, value: string, keys: ContactKeys = contactKeys()): Buffer {
  const plain = Buffer.from(value, 'utf8');
  if (plain.length === 0 || plain.length > MAX_PLAIN_BYTES) throw new Error('lock: value empty or too long');
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv('aes-256-gcm', keys.lock, nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(associatedData(keys.version, kind));
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([Buffer.from([keys.version]), nonce, body, cipher.getAuthTag()]);
}

/**
 * The value back from its locked form; throws when the key, the kind or any byte is wrong.
 * Nothing in network step 2 calls it but the tests: no screen, file or message reads a stored
 * detail or position (PLAN §2 a). A caller needs the owner's word.
 */
export function unlock(kind: LockKind, locked: Uint8Array, keys: ContactKeys = contactKeys()): string {
  const blob = Buffer.from(locked);
  if (blob.length < 1 + NONCE_BYTES + 1 + TAG_BYTES) throw new Error('unlock: too short');
  if (blob[0] !== keys.version) throw new Error('unlock: another key version');
  const nonce = blob.subarray(1, 1 + NONCE_BYTES);
  const tag = blob.subarray(blob.length - TAG_BYTES);
  const decipher = createDecipheriv('aes-256-gcm', keys.lock, nonce, { authTagLength: TAG_BYTES });
  decipher.setAAD(associatedData(blob[0], kind));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(blob.subarray(1 + NONCE_BYTES, blob.length - TAG_BYTES)), decipher.final()]).toString('utf8');
}

/** What is stored of a detail: its way, mark, locked form and mask. The detail itself is not in it. */
export interface SealedDetail {
  way: Way;
  mark: string;
  locked: Buffer;
  masked: string | null;
}

/** Seals a normalised detail for app.account_way (and for the join cookie, src/lib/auth/join-proof.ts). */
export function sealDetail(way: Way, normalised: string, keys: ContactKeys = contactKeys()): SealedDetail {
  return {
    way,
    mark: markOf(way, normalised, keys),
    locked: lock(way, normalised, keys),
    masked: way === 'email' ? maskEmail(normalised) : way === 'mobile' ? maskMobile(normalised) : null,
  };
}
