// The VAPID key pair that identifies DeshMap to the push services (RFC 8292). Read from the
// settings file at run time (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY; VAPID_SUBJECT optional), never
// from the repository. Without both keys push is off: the site says alerts are not available, the
// subscribe endpoint answers 503 and the worker sends nothing. Everything else works.

export interface VapidConfig {
  /** URL-safe base64 of the uncompressed P-256 public key (65 bytes): what the browser subscribes with. */
  publicKey: string;
  privateKey: string;
  /** A contact for the push services: an https URL of the site, or a mailto: address. */
  subject: string;
}

const PUBLIC_KEY = /^[A-Za-z0-9_-]{86,88}=?$/;
const PRIVATE_KEY = /^[A-Za-z0-9_-]{42,44}=?$/;

function decodedLength(key: string): number {
  return Buffer.from(key, 'base64url').length;
}

let warned = false;

/** The keys, or null when push is not configured (or the keys are malformed: said once in the log). */
export function vapidConfig(env: Record<string, string | undefined> = process.env): VapidConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  const ok = PUBLIC_KEY.test(publicKey) && PRIVATE_KEY.test(privateKey) && decodedLength(publicKey) === 65 && decodedLength(privateKey) === 32;
  if (!ok) {
    if (!warned) console.warn('[push] VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY are not a P-256 key pair in URL-safe base64; push is off');
    warned = true;
    return null;
  }
  return { publicKey, privateKey, subject: pushSubject(env) };
}

/** VAPID_SUBJECT, else the site's own https address, else a placeholder the push services accept. */
export function pushSubject(env: Record<string, string | undefined> = process.env): string {
  const subject = env.VAPID_SUBJECT?.trim();
  if (subject && /^(mailto:|https:\/\/)/.test(subject)) return subject;
  const origin = env.DESHMAP_ORIGIN?.trim();
  if (origin && origin.startsWith('https://')) return new URL(origin).origin;
  return 'mailto:alerts@deshmap.invalid';
}
