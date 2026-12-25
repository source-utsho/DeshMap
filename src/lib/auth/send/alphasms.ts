// Text messages by Alpha SMS, api.sms.net.bd (PLAN §2 g, card C5). One POST per code with a form
// body, because the provider takes its key as a parameter: in the body it is never in an address,
// so never in a proxy's or the provider's access log. Answers: `error: 0` with `data.request_id` is
// sent; 416 (no valid number) and 420 (content blocked) mean it will not send this message,
// `refused`; every other code, an answer that cannot be read and no connection are `failed`; no
// answer (or no whole body) within 8 seconds is `not_known`: the text may still arrive. So is
// `error: 0` with no `request_id`: the provider took it but gave no id. A failure writes one log
// line with a reason word and the provider's error number only: never the number sent to, the
// message or the key. Proved against a fake fetch only.

import type { Env, OutMessage, SendDeps, Sender } from './index';

export const ALPHASMS_SEND_URL = 'https://api.sms.net.bd/sendsms';
export const ALPHASMS_BALANCE_URL = 'https://api.sms.net.bd/user/balance/';
export const ALPHASMS_TIMEOUT_MS = 8_000;

/** Why a send or a balance ask did not work; words the console can show (`low_balance`: out of money). */
export type AlphaReason =
  | 'bad_request'
  | 'not_authorised'
  | 'bad_sender'
  | 'too_long'
  | 'bad_number'
  | 'low_balance'
  | 'blocked'
  | 'provider_error'
  | 'bad_answer'
  | 'timeout'
  | 'unreachable'
  | 'not_set_up';

export type AlphaSendResult = { ok: true; id: string } | { ok: false; why: 'refused' | 'failed' | 'not_known'; reason: AlphaReason };
export type AlphaBalance = { ok: true; balance: number } | { ok: false; reason: AlphaReason };

const REASONS: Record<number, AlphaReason> = {
  400: 'bad_request',
  405: 'not_authorised',
  413: 'bad_sender',
  415: 'too_long',
  416: 'bad_number',
  417: 'low_balance',
  420: 'blocked',
};
const REFUSED = new Set([416, 420]);

/** The reason word for a provider error code; codes not in its documentation are `provider_error`. */
export function alphaReason(error: number): AlphaReason {
  return REASONS[error] ?? 'provider_error';
}

/** +8801XXXXXXXXX (contact.ts's normal form) as the provider writes it, 8801XXXXXXXXX; else null. */
export function alphaNumber(to: string): string | null {
  return /^\+8801[3-9]\d{8}$/.test(to) ? to.slice(1) : null;
}

function settings(env: Env): { key: string; senderId?: string } | null {
  const key = env.DESHMAP_ALPHASMS_KEY?.trim();
  const senderId = env.DESHMAP_ALPHASMS_SENDER?.trim();
  return key ? { key, ...(senderId ? { senderId } : {}) } : null;
}

type Answer = { error: number | null; data: Record<string, unknown> | null };

/** The provider's `error` as a whole number, also when sent as a string; null when there is none. */
function readAnswer(json: unknown): Answer {
  const o = json && typeof json === 'object' ? (json as Record<string, unknown>) : {};
  const raw = o.error;
  const error = typeof raw === 'number' && Number.isSafeInteger(raw) ? raw : typeof raw === 'string' && /^\d{1,6}$/.test(raw) ? Number(raw) : null;
  const data = o.data && typeof o.data === 'object' ? (o.data as Record<string, unknown>) : null;
  return { error, data };
}

type Posted = { ok: true; answer: Answer } | { ok: false; reason: AlphaReason; error?: number; status?: number };

/**
 * One ask with a time limit (8 seconds for a send), the body's read included. The caller may share
 * one controller between asks so that together they keep to one limit.
 */
async function ask(url: string, init: RequestInit, fetch: typeof globalThis.fetch, controller: AbortController): Promise<Posted> {
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const answer = readAnswer(await response.json().catch(() => null));
    // The body did not come in time: the provider may have taken the request all the same.
    if (controller.signal.aborted) return { ok: false, reason: 'timeout' };
    if (answer.error !== null && answer.error !== 0) {
      return { ok: false, reason: alphaReason(answer.error), error: answer.error };
    }
    if (!response.ok) return { ok: false, reason: 'provider_error', status: response.status };
    if (answer.error !== 0) return { ok: false, reason: 'bad_answer' };
    return { ok: true, answer };
  } catch {
    // The error's own text may name the address (undici's do), so only a reason word leaves here.
    return { ok: false, reason: controller.signal.aborted ? 'timeout' : 'unreachable' };
  }
}

/** One form POST: the key goes in the body, never in an address. */
async function post(url: string, form: Record<string, string>, fetch: typeof globalThis.fetch, timeoutMs = ALPHASMS_TIMEOUT_MS): Promise<Posted> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await ask(url, formPost(form), fetch, controller);
  } finally {
    clearTimeout(timer);
  }
}

function formPost(form: Record<string, string>): RequestInit {
  return {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form),
  };
}

async function send(message: OutMessage, { env, fetch }: SendDeps): Promise<AlphaSendResult> {
  const s = settings(env);
  if (!s || message.way !== 'mobile') return { ok: false, why: 'refused', reason: 'not_set_up' };
  const to = alphaNumber(message.to);
  if (!to) return { ok: false, why: 'refused', reason: 'bad_number' };
  const form: Record<string, string> = { api_key: s.key, msg: message.text, to };
  if (s.senderId) form.sender_id = s.senderId;
  const posted = await post(ALPHASMS_SEND_URL, form, fetch);
  if (posted.ok) {
    const id = posted.answer.data?.request_id;
    if ((typeof id === 'number' && Number.isFinite(id)) || (typeof id === 'string' && id)) return { ok: true, id: String(id) };
    // `error: 0` says the provider took the text; without an id it cannot be told it did not go.
    console.warn('[alphasms] send not_known: bad_answer');
    return { ok: false, why: 'not_known', reason: 'bad_answer' };
  }
  const why = posted.error !== undefined && REFUSED.has(posted.error) ? 'refused' : posted.reason === 'timeout' ? 'not_known' : 'failed';
  // Only numbers the provider or HTTP gave, never anything from the message or the settings.
  const detail = posted.error !== undefined ? ` (error ${posted.error})` : posted.status !== undefined ? ` (http ${posted.status})` : '';
  console.warn(`[alphasms] send ${why}: ${posted.reason}${detail}`);
  return { ok: false, why, reason: posted.reason };
}

export const alphasmsSender: Sender = {
  transport: 'alphasms',
  ways: ['mobile'],
  setUp: (env) => settings(env) !== null,
  send,
};

/**
 * The account's credit in taka, for the console's "balance low" line. The documentation shows a
 * GET with the key in the address; this asks by POST with a form body first, as sendsms takes, so
 * the key stays out of addresses whenever the POST works (to be confirmed once the owner has the
 * account). Only when the POST is answered with neither a balance nor "not authorised" does it ask
 * once the documented way (card C15 item 18): the key is then in that one address, sent over TLS to
 * the provider only, and never logged or returned. No answer in time, or no connection, is not asked
 * again: the GET would meet the same. Both asks keep to one `timeoutMs` (the send's 8 s by default).
 * Since the POST is unconfirmed, a failure here proves nothing about the account: the console reads
 * every failure but `not_authorised` as "balance not known" (counts.ts).
 */
export async function alphaBalance({ env, fetch, timeoutMs = ALPHASMS_TIMEOUT_MS }: Pick<SendDeps, 'env' | 'fetch'> & { timeoutMs?: number }): Promise<AlphaBalance> {
  const s = settings(env);
  if (!s) return { ok: false, reason: 'not_set_up' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // A balance is read now or not at all: no cache (Next's data cache included) may answer for the
    // provider, and the GET's address holds the key, so it must never be kept (C15 item 45).
    const posted = balanceOf(await ask(ALPHASMS_BALANCE_URL, { ...formPost({ api_key: s.key }), cache: 'no-store' }, fetch, controller));
    if (posted.ok || posted.reason === 'not_authorised' || posted.reason === 'timeout' || posted.reason === 'unreachable') return posted;
    const url = `${ALPHASMS_BALANCE_URL}?${new URLSearchParams({ api_key: s.key })}`;
    return balanceOf(await ask(url, { method: 'GET', headers: { accept: 'application/json' }, cache: 'no-store' }, fetch, controller));
  } finally {
    clearTimeout(timer);
  }
}

/** A balance in taka from an answer: a number or a decimal string, never below zero. */
function balanceOf(asked: Posted): AlphaBalance {
  if (!asked.ok) return { ok: false, reason: asked.reason };
  const raw = asked.answer.data?.balance;
  const balance = typeof raw === 'number' && raw >= 0 ? raw : typeof raw === 'string' && /^\d+(\.\d+)?$/.test(raw.trim()) ? Number(raw) : NaN;
  return Number.isFinite(balance) ? { ok: true, balance } : { ok: false, reason: 'bad_answer' };
}
