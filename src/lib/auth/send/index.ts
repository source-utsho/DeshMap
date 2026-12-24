// The senders of sign-up codes (PLAN §2 g, h) and which ways are set up on this server. A sender is
// one file with the Sender shape and one line in SENDERS; nothing else learns its name. The
// transport of each way is a setting (DESHMAP_EMAIL_TRANSPORT, DESHMAP_SMS_TRANSPORT), so changing
// sender is a settings change and a restart.

import 'server-only';
import { contactKeys, type Way } from '../contact';
import { facebookConfig } from '../facebook';
import { netSignup } from '../../switches';
import { alphasmsSender } from './alphasms';
import { fileSender } from './file';
import { smsOriginSetUp } from './message';
import { postmarkSender } from './postmark';
import { screenSender } from './screen';

export type Env = Record<string, string | undefined>;

/** The ways a code is sent by; Facebook proves itself without one. */
export type CodeWay = Exclude<Way, 'facebook'>;

/** One code message. `code` is there for the screen sender only; no sender writes it anywhere else. */
export interface OutMessage {
  way: CodeWay;
  /** The normalised address or number. */
  to: string;
  /** Email only. */
  subject?: string;
  text: string;
  code: string;
}

/**
 * `refused`: this sender will not send this message (not set up, or the address is one it will not
 * send to); `failed`: it tried and the message did not go (no connection, or an error answer);
 * `not_known`: the request left and no answer came in time, so the message may still arrive (the
 * engine then keeps the code, as for a sent one). `shown` is the code, from `screen` only.
 */
export type SendResult = { ok: true; id: string; shown?: string } | { ok: false; why: 'refused' | 'failed' | 'not_known' };

export interface SendDeps {
  env: Env;
  now: Date;
  fetch: typeof fetch;
}

export interface Sender {
  /** The setting's word for it: lower-case letters, as app.send_count.transport checks. */
  transport: string;
  ways: readonly CodeWay[];
  /** Its own settings are there (a token, a folder, the preview gate). */
  setUp(env: Env): boolean;
  /** Never throws, never logs the code or the address. */
  send(message: OutMessage, deps: SendDeps): Promise<SendResult>;
}

/** Every sender there is. Network step 2 card C5 adds the text sender here. */
export const SENDERS: readonly Sender[] = [fileSender, screenSender, postmarkSender, alphasmsSender];

/** The order the Join sheet shows the ways in (SPEC B1). */
const ORDER = ['mobile', 'email', 'facebook'] as const satisfies readonly Way[];

/** The transport the settings name for a way, trimmed and lower-cased; undefined when none. */
export function transportOf(way: CodeWay, env: Env = process.env): string | undefined {
  const raw = way === 'email' ? env.DESHMAP_EMAIL_TRANSPORT : env.DESHMAP_SMS_TRANSPORT;
  const word = raw?.trim().toLowerCase();
  return word ? word : undefined;
}

/** The transports that send nothing to a phone: they need no site address for the text's last line. */
const NO_PHONE = new Set(['file', 'screen']);

function hasContactKey(env: Env): boolean {
  try {
    contactKeys(env.DESHMAP_CONTACT_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * The sender of a way when it is set up, else null. Without the contact key no way is: a code
 * could be sent but no account could store the detail it proves. Without a valid DESHMAP_ORIGIN the
 * mobile way is not, but by `file` or `screen`.
 */
export function senderFor(way: CodeWay, env: Env = process.env): Sender | null {
  if (!hasContactKey(env)) return null;
  const transport = transportOf(way, env);
  if (!transport) return null;
  const sender = SENDERS.find((s) => s.transport === transport && s.ways.includes(way));
  if (!sender || !sender.setUp(env)) return null;
  // A real text needs the site's host for its last line (send/message.ts smsOriginSetUp).
  if (way === 'mobile' && !NO_PHONE.has(sender.transport) && !smsOriginSetUp(env.DESHMAP_ORIGIN)) return null;
  return sender;
}

// facebookConfig is the one test of the app's settings, so the way is listed only where
// /api/auth/facebook/start and the callback answer (review of C10a, 2).
function facebookSetUp(env: Env): boolean {
  return hasContactKey(env) && facebookConfig(env) !== null;
}

/** The ways set up on this server, in the sheet's order. */
export function waysSetUp(env: Env = process.env): Way[] {
  return ORDER.filter((way) => (way === 'facebook' ? facebookSetUp(env) : senderFor(way, env) !== null));
}

/** Sign-up shows anywhere only when its switch is on and at least one way is set up (SPEC B1). */
export function signupLive(env: Env = process.env): boolean {
  return netSignup(env) && waysSetUp(env).length > 0;
}
