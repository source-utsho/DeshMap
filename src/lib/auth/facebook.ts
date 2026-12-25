// Sign-in with Facebook, the manual server flow (network step 2, B5, B22; PLAN §2 j). Pure: no
// database, no cookies, so it is unit-tested with a fake fetch; the two addresses that use it are
// src/app/api/auth/facebook/start and src/app/auth/facebook/callback.
//
// The flow, as Meta documents it (Graph v27.0): the browser goes to Facebook's dialog with our app
// id, the one fixed callback address and a random `state`; Facebook comes back to that address with
// `code` and the same `state` (or `error=access_denied` when the person says no); the server trades
// the code for a user token, then asks `debug_token` with the app token whether that token is for
// this app, valid and a person's, and takes the app-scoped `user_id`. The token is used for that one
// question and dropped: never stored, never logged. Nothing else is asked of Facebook (no email,
// no name, no picture), so nothing else can be kept (B22).
//
// The `state`, what the flow is for and the screen to return to travel in the signed `dm_join`
// cookie (SameSite=Lax, httpOnly, 10 minutes), never in the callback address: Facebook matches that
// address exactly.

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { normaliseFacebookId } from './contact';

export const GRAPH_VERSION = 'v27.0';
export const DIALOG_DEFAULT = 'https://www.facebook.com';
export const GRAPH_DEFAULT = 'https://graph.facebook.com';
/** The one callback address, outside /api/: the gate refuses every cross-site read of /api/ (ND1). */
export const CALLBACK_PATH = '/auth/facebook/callback';
/** How long a started sign-in may take on Facebook's screen. */
export const FLOW_SECONDS = 600;
const TIMEOUT_MS = 10_000;

type Env = Record<string, string | undefined>;

export interface FacebookConfig {
  appId: string;
  appSecret: string;
  /** Origin of the dialog: Facebook's, or the fake's in tests. */
  dialogBase: string;
  /** Origin of the Graph API. */
  graphBase: string;
}

/**
 * The test settings (DESHMAP_FB_DIALOG_URL, DESHMAP_FB_GRAPH_URL) are honoured only off the live
 * site: outside a production build, or on the e2e server (DESHMAP_E2E=1, the guard of the file
 * sender in send/file.ts). On the live site Facebook's own hosts are used whatever they say, so a
 * wrong setting there cannot send the app secret to another host.
 */
function testAddressesAllowed(env: Env): boolean {
  return env.NODE_ENV !== 'production' || env.DESHMAP_E2E?.trim() === '1';
}

/**
 * An address in the settings for the fake Facebook: taken only as a bare origin, over https or on
 * this machine, so a mistyped setting cannot send the app secret to some other host.
 */
function baseOf(raw: string | undefined, fallback: string, env: Env): string | null {
  const value = raw?.trim();
  if (!value || !testAddressesAllowed(env)) return fallback;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.username || url.password || url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) return null;
  const loopback = url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '[::1]';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) return null;
  // The e2e server is a production build: there the fake is on this machine or nowhere (C15 item 29),
  // so a stray setting cannot point the live site's code at a host elsewhere.
  if (env.DESHMAP_E2E?.trim() === '1' && !loopback) return null;
  return url.origin;
}

/**
 * The app's settings, or null when Facebook is not set up on this server. The one test of "set up":
 * waysSetUp (send/index.ts) lists Facebook only when this answers, so the button never shows for
 * addresses that would answer 404.
 */
export function facebookConfig(env: Env = process.env): FacebookConfig | null {
  const appId = env.DESHMAP_FB_APP_ID?.trim();
  const appSecret = env.DESHMAP_FB_APP_SECRET?.trim();
  if (!appId || !/^\d{1,32}$/.test(appId)) return null;
  if (!appSecret || !/^[\x21-\x7e]{8,256}$/.test(appSecret)) return null;
  const dialogBase = baseOf(env.DESHMAP_FB_DIALOG_URL, DIALOG_DEFAULT, env);
  const graphBase = baseOf(env.DESHMAP_FB_GRAPH_URL, GRAPH_DEFAULT, env);
  if (!dialogBase || !graphBase) return null;
  return { appId, appSecret, dialogBase, graphBase };
}

/** Facebook's screen: our app id, the exact callback, the state, and only the identity (B5). */
export function dialogUrl(config: FacebookConfig, { redirectUri, state }: { redirectUri: string; state: string }): string {
  const url = new URL(`${config.dialogBase}/${GRAPH_VERSION}/dialog/oauth`);
  url.searchParams.set('client_id', config.appId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('state', state);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'public_profile');
  return url.href;
}

/** 32 random bytes, base64url. */
export function newState(): string {
  return randomBytes(32).toString('base64url');
}

/** Constant time, whatever the lengths: both sides are hashed to the same length first. */
export function stateMatches(given: string | null | undefined, expected: string): boolean {
  if (typeof given !== 'string' || !given || !expected) return false;
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b) && given.length === expected.length;
}

/**
 * The screen to come back to, when it is one of DeshMap's own: a path (with its query) on this
 * site, not an address of the API or of this flow, written plainly. Anything else is null: the
 * start address refuses it, so no sign-in can end on another site (open redirect).
 */
export function safeReturnTo(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) return null;
  if (!value.startsWith('/') || value.startsWith('//')) return null;
  // Backslashes, spaces, control characters, a fragment (the callback adds its own) and escapes of
  // "/" or "\": nothing DeshMap's own screens have, and each has been used to step off a site.
  if (/[\\\s\x00-\x1f\x7f#]|%2f|%5c/i.test(value)) return null;
  const probe = 'https://deshmap.invalid';
  let url: URL;
  try {
    url = new URL(value, probe);
  } catch {
    return null;
  }
  if (url.origin !== probe || url.pathname + url.search !== value) return null;
  const path = url.pathname.toLowerCase();
  if (path === '/api' || path.startsWith('/api/') || path === '/auth' || path.startsWith('/auth/')) return null;
  return value;
}

export type FacebookPurpose = 'join' | 'add';

/** What the dm_join cookie holds between the start and Facebook's return. */
export interface FacebookFlow {
  state: string;
  /** join: sign in or start an account; add: add Facebook to the signed-in account (C11's screen). */
  purpose: FacebookPurpose;
  returnTo: string;
  /** add only: the account that started it, which must still be the one signed in at the end. */
  accountId: string | null;
}

const PURPOSE = 'join:facebook:v1';
const MAX_LENGTH = 2048;
const STATE = /^[A-Za-z0-9_-]{43}$/;
const ACCOUNT = /^[A-Za-z0-9_-]{16,64}$/;

interface Keyed {
  key: Buffer;
  now: Date;
}

function signature(payload: string, key: Buffer): Buffer {
  return createHmac('sha256', key).update(`${PURPOSE}\u0000${payload}`).digest();
}

/** The cookie's value: base64url of the flow with its end, a dot, its signature. */
export function flowValue(flow: FacebookFlow, { key, now }: Keyed): string {
  const body = { v: 1, p: 'facebook', s: flow.state, u: flow.purpose, r: flow.returnTo, a: flow.accountId, e: Math.floor(now.getTime() / 1000) + FLOW_SECONDS };
  const payload = Buffer.from(JSON.stringify(body)).toString('base64url');
  return `${payload}.${signature(payload, key).toString('base64url')}`;
}

/** The flow in a cookie's value, or null when it is changed, signed by another key or for another use, or ended. */
export function readFlow(value: string | null | undefined, { key, now }: Keyed): FacebookFlow | null {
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
  if (body.v !== 1 || body.p !== 'facebook') return null;
  if (typeof body.e !== 'number' || body.e * 1000 < now.getTime()) return null;
  if (typeof body.s !== 'string' || !STATE.test(body.s)) return null;
  if (body.u !== 'join' && body.u !== 'add') return null;
  const returnTo = safeReturnTo(body.r);
  if (!returnTo) return null;
  if (body.a !== null && (typeof body.a !== 'string' || !ACCOUNT.test(body.a))) return null;
  if (body.u === 'add' && body.a === null) return null;
  return { state: body.s, purpose: body.u, returnTo, accountId: body.a as string | null };
}

/**
 * Why Facebook's answer was not taken. The words Facebook sends with an error are never kept: they
 * are not for the visitor (and could carry markup), and they are not logged.
 */
export type IdentityFailure = 'exchange' | 'check' | 'other_app' | 'not_valid' | 'bad_id' | 'network';
export type IdentityResult = { ok: true; userId: string } | { ok: false; why: IdentityFailure };

const CODE = /^[\x21-\x7e]{1,2048}$/;

/** Facebook's answers are a few hundred bytes; anything far larger is not one of them. */
const MAX_BODY = 64 * 1024;

/** The body as text, or null past MAX_BODY: read piece by piece, so a huge answer is never held whole. */
async function cappedText(response: Response): Promise<string | null> {
  const claimed = Number(response.headers.get('content-length'));
  if (Number.isFinite(claimed) && claimed > MAX_BODY) return null;
  if (!response.body) return '';
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }
  return Buffer.concat(parts).toString('utf8');
}

/**
 * One GET to the Graph API. Redirects are not followed (the secret is in the address, so a 3xx must
 * not carry it anywhere else): any 3xx, or a browser-style opaque redirect, is a failure.
 */
async function getJson(url: URL, fetchFn: typeof fetch, timeoutMs: number): Promise<{ ok: boolean; body: unknown }> {
  const response = await fetchFn(url, { method: 'GET', redirect: 'manual', headers: { accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs), cache: 'no-store' });
  if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) {
    await response.body?.cancel().catch(() => {});
    return { ok: false, body: null };
  }
  const text = await cappedText(response);
  if (text === null) return { ok: false, body: null };
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  return { ok: response.ok, body };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The app-scoped Facebook id of the person who said yes, from the code Facebook returned. Never
 * throws and never logs: the app secret travels only to the Graph API, in its two calls.
 */
export async function facebookIdentity(
  code: string,
  { config, redirectUri, fetch: fetchFn = fetch, timeoutMs = TIMEOUT_MS }: { config: FacebookConfig; redirectUri: string; fetch?: typeof fetch; timeoutMs?: number },
): Promise<IdentityResult> {
  if (!CODE.test(code)) return { ok: false, why: 'exchange' };
  try {
    const exchange = new URL(`${config.graphBase}/${GRAPH_VERSION}/oauth/access_token`);
    exchange.searchParams.set('client_id', config.appId);
    exchange.searchParams.set('redirect_uri', redirectUri);
    exchange.searchParams.set('client_secret', config.appSecret);
    exchange.searchParams.set('code', code);
    const traded = await getJson(exchange, fetchFn, timeoutMs);
    const token = traded.ok && isRecord(traded.body) ? traded.body.access_token : undefined;
    if (typeof token !== 'string' || !CODE.test(token)) return { ok: false, why: 'exchange' };

    const check = new URL(`${config.graphBase}/${GRAPH_VERSION}/debug_token`);
    check.searchParams.set('input_token', token);
    check.searchParams.set('access_token', `${config.appId}|${config.appSecret}`);
    const checked = await getJson(check, fetchFn, timeoutMs);
    const data = checked.ok && isRecord(checked.body) && isRecord(checked.body.data) ? checked.body.data : null;
    if (!data) return { ok: false, why: 'check' };
    if (String(data.app_id ?? '') !== config.appId) return { ok: false, why: 'other_app' };
    if (data.is_valid !== true || data.type !== 'USER') return { ok: false, why: 'not_valid' };
    // A string of digits only: a JSON number above 2^53 has already lost digits, and would name another person.
    const userId = typeof data.user_id === 'string' ? normaliseFacebookId(data.user_id) : null;
    if (!userId) return { ok: false, why: 'bad_id' };
    return { ok: true, userId };
  } catch {
    return { ok: false, why: 'network' };
  }
}
