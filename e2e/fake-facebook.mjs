// A fake Facebook for the network step 2 tests (E2E_NET2=1; playwright.config.ts starts and stops
// it). It answers the three addresses DeshMap's manual flow uses (src/lib/auth/facebook.ts), in
// the shapes Meta documents for Graph v27.0, so no test ever reaches facebook.com. It listens on
// 127.0.0.1 only and keeps everything in memory.
//
//   GET /v27.0/dialog/oauth      a page with "yes" and "no" links back to redirect_uri
//   GET /v27.0/oauth/access_token  code → user token (a code works once, as on Facebook)
//   GET /v27.0/debug_token       the token's app_id, is_valid, type and user_id, asked with the app token
//
// A test steers the person and the answer by adding to the dialog address: fake_user (the
// app-scoped id), fake_app (the token is for another app), fake_invalid=1, fake_type, and
// fake_exchange=fail (the code exchange answers Facebook's error). GET /fake/code?code= says how
// many times a code was offered for exchange. Settings: FAKE_FB_PORT, FAKE_FB_APP_ID, FAKE_FB_APP_SECRET.

import { createServer } from 'node:http';
import { randomBytes, randomInt } from 'node:crypto';

const PORT = Number(process.env.FAKE_FB_PORT);
const APP_ID = process.env.FAKE_FB_APP_ID;
const SECRET = process.env.FAKE_FB_APP_SECRET;
if (!PORT || !APP_ID || !SECRET) throw new Error('fake-facebook: FAKE_FB_PORT, FAKE_FB_APP_ID and FAKE_FB_APP_SECRET are needed');

/** Strings e2e/net2-facebook-request.spec.ts searches DeshMap's tables for: never stored (B22). */
const FAKE_NAME = 'E2E Fakename Fbuser';
const TOKEN_PREFIX = 'E2EFAKEFBTOKEN';

const codes = new Map(); // code → { userId, appId, valid, type, redirectUri, exchange, tries, used }
const tokens = new Map(); // token → { userId, appId, valid, type }

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};
// Facebook's error shape, with markup in the words: DeshMap must never show or render them.
const fbError = (res, message) =>
  json(res, 400, { error: { message: `<b>E2E fake error</b> ${message}`, type: 'OAuthException', code: 100, fbtrace_id: 'E2Efbtrace' } });
const backTo = (redirectUri, params) => {
  const url = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.href;
};

function dialog(q, res) {
  const redirectUri = q.get('redirect_uri');
  if (q.get('client_id') !== APP_ID || !redirectUri) return fbError(res, 'Invalid app ID or redirect_uri.');
  const state = q.get('state') ?? '';
  const code = `E2Ecode${randomBytes(24).toString('base64url')}`;
  codes.set(code, {
    userId: q.get('fake_user') || String(randomInt(1e9, 2 ** 47)),
    appId: q.get('fake_app') || APP_ID,
    valid: q.get('fake_invalid') !== '1',
    type: q.get('fake_type') || 'USER',
    redirectUri,
    exchange: q.get('fake_exchange') || 'ok',
    tries: 0,
    used: false,
  });
  const yes = backTo(redirectUri, { code, state });
  const no = backTo(redirectUri, { error_reason: 'user_denied', error: 'access_denied', error_description: 'Permissions error.', state });
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Fake Facebook</title><body><h1>Fake Facebook</h1><p>Continue as ${esc(FAKE_NAME)}?</p>
<p>Asked for: ${esc(q.get('scope') ?? '(nothing)')}</p>
<a data-testid="fake-facebook-yes" href="${esc(yes)}">Continue</a>
<a data-testid="fake-facebook-no" href="${esc(no)}">Not now</a></body></html>`);
}

function exchange(q, res) {
  const entry = codes.get(q.get('code') ?? '');
  if (entry) entry.tries += 1;
  if (q.get('client_id') !== APP_ID || q.get('client_secret') !== SECRET) return fbError(res, 'Error validating client secret.');
  if (!entry || entry.used || entry.exchange === 'fail') return fbError(res, 'This authorization code has been used.');
  if (q.get('redirect_uri') !== entry.redirectUri) return fbError(res, 'redirect_uri isn’t identical to the one used in the dialog.');
  entry.used = true;
  const token = `${TOKEN_PREFIX}${randomBytes(24).toString('hex')}`;
  tokens.set(token, { userId: entry.userId, appId: entry.appId, valid: entry.valid, type: entry.type });
  json(res, 200, { access_token: token, token_type: 'bearer', expires_in: 5183944 });
}

function debugToken(q, res) {
  if (q.get('access_token') !== `${APP_ID}|${SECRET}`) return fbError(res, 'Invalid OAuth access token.');
  const t = tokens.get(q.get('input_token') ?? '');
  const now = Math.floor(Date.now() / 1000);
  if (!t) return json(res, 200, { data: { is_valid: false, error: { code: 190, message: 'Invalid OAuth access token.' }, scopes: [] } });
  json(res, 200, {
    data: { app_id: t.appId, type: t.type, application: 'E2E fake app', expires_at: now + 5000, is_valid: t.valid, issued_at: now, scopes: ['public_profile'], user_id: t.userId },
  });
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);
  if (req.method !== 'GET') return json(res, 405, { error: 'GET only' });
  const q = url.searchParams;
  switch (url.pathname) {
    case '/health':
      return json(res, 200, { ok: true });
    case '/v27.0/dialog/oauth':
      return dialog(q, res);
    case '/v27.0/oauth/access_token':
      return exchange(q, res);
    case '/v27.0/debug_token':
      return debugToken(q, res);
    case '/fake/code':
      return json(res, 200, { tries: codes.get(q.get('code') ?? '')?.tries ?? 0 });
    default:
      return json(res, 404, { error: 'not here' });
  }
});
server.listen(PORT, '127.0.0.1');
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
