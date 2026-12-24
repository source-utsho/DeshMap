import { randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CALLBACK_PATH,
  DIALOG_DEFAULT,
  FLOW_SECONDS,
  GRAPH_DEFAULT,
  GRAPH_VERSION,
  dialogUrl,
  facebookConfig,
  facebookIdentity,
  flowValue,
  newState,
  readFlow,
  safeReturnTo,
  stateMatches,
  type FacebookConfig,
} from './facebook';

// Facebook is proved against a fake fetch only: nothing here reaches facebook.com.
const APP_ID = '900000000000001';
const SECRET = randomBytes(16).toString('hex');
const config: FacebookConfig = { appId: APP_ID, appSecret: SECRET, dialogBase: 'http://127.0.0.1:9', graphBase: 'http://127.0.0.1:9' };
const REDIRECT = 'https://deshmap.example.com/auth/facebook/callback';
const USER = '100000000000042';

type Answer = { status: number; body: unknown } | 'throw';
function fakeFetch(...answers: Answer[]) {
  const calls: URL[] = [];
  const fn = (async (url: string | URL | Request) => {
    calls.push(new URL(String(url)));
    const answer = answers.shift();
    if (!answer || answer === 'throw') throw new TypeError(`fetch failed ${String(url)}`);
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { fn, calls };
}
const tokenAnswer = (token = 'E2EFAKEFBTOKEN-unit'): Answer => ({ status: 200, body: { access_token: token, token_type: 'bearer', expires_in: 5000 } });
const debugAnswer = (data: Record<string, unknown>): Answer => ({
  status: 200,
  body: { data: { app_id: APP_ID, type: 'USER', application: 'e2e', expires_at: 2e9, is_valid: true, issued_at: 1.7e9, scopes: ['public_profile'], user_id: USER, ...data } },
});
const fbError = (message: string): Answer => ({ status: 400, body: { error: { message, type: 'OAuthException', code: 100, fbtrace_id: 'Axyz' } } });

afterEach(() => vi.restoreAllMocks());

describe('facebookConfig', () => {
  it('is set up only with an app id and an app secret', () => {
    expect(facebookConfig({})).toBeNull();
    expect(facebookConfig({ DESHMAP_FB_APP_ID: APP_ID })).toBeNull();
    expect(facebookConfig({ DESHMAP_FB_APP_SECRET: SECRET })).toBeNull();
    expect(facebookConfig({ DESHMAP_FB_APP_ID: ' ', DESHMAP_FB_APP_SECRET: SECRET })).toBeNull();
    expect(facebookConfig({ DESHMAP_FB_APP_ID: 'not-digits', DESHMAP_FB_APP_SECRET: SECRET })).toBeNull();
    expect(facebookConfig({ DESHMAP_FB_APP_ID: APP_ID, DESHMAP_FB_APP_SECRET: 'has space' })).toBeNull();
  });

  it('defaults to Facebook’s own addresses', () => {
    expect(facebookConfig({ DESHMAP_FB_APP_ID: APP_ID, DESHMAP_FB_APP_SECRET: SECRET })).toEqual({
      appId: APP_ID,
      appSecret: SECRET,
      dialogBase: 'https://www.facebook.com',
      graphBase: 'https://graph.facebook.com',
    });
    expect(DIALOG_DEFAULT).toBe('https://www.facebook.com');
    expect(GRAPH_DEFAULT).toBe('https://graph.facebook.com');
    expect(GRAPH_VERSION).toBe('v27.0');
  });

  it('takes other addresses (the fake) only over https or on this machine', () => {
    const base = { DESHMAP_FB_APP_ID: APP_ID, DESHMAP_FB_APP_SECRET: SECRET };
    expect(facebookConfig({ ...base, DESHMAP_FB_DIALOG_URL: 'http://127.0.0.1:3746/', DESHMAP_FB_GRAPH_URL: 'http://localhost:3746' })).toMatchObject({
      dialogBase: 'http://127.0.0.1:3746',
      graphBase: 'http://localhost:3746',
    });
    for (const bad of ['http://fake.example.com', 'ftp://127.0.0.1', 'not a url', 'http://127.0.0.1:3746/path', 'https://user:pw@example.com']) {
      expect(facebookConfig({ ...base, DESHMAP_FB_GRAPH_URL: bad }), bad).toBeNull();
      expect(facebookConfig({ ...base, DESHMAP_FB_DIALOG_URL: bad }), bad).toBeNull();
    }
  });
});

describe('dialogUrl (B5)', () => {
  it('asks for the identity only, with the exact callback and the state', () => {
    const state = newState();
    const url = new URL(dialogUrl({ ...config, dialogBase: DIALOG_DEFAULT }, { redirectUri: REDIRECT, state }));
    expect(url.origin + url.pathname).toBe('https://www.facebook.com/v27.0/dialog/oauth');
    expect([...url.searchParams.keys()].sort()).toEqual(['client_id', 'redirect_uri', 'response_type', 'scope', 'state']);
    expect(url.searchParams.get('client_id')).toBe(APP_ID);
    expect(url.searchParams.get('redirect_uri')).toBe(REDIRECT);
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('scope')).toBe('public_profile');
    expect(url.searchParams.get('state')).toBe(state);
    expect(url.href).not.toContain(SECRET);
    expect(url.href).not.toMatch(/email|friends|publish|user_/);
    expect(CALLBACK_PATH).toBe('/auth/facebook/callback');
  });
});

describe('state', () => {
  it('is new each time, long and URL-safe', () => {
    const a = newState();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newState()).not.toBe(a);
  });

  it('matches only itself', () => {
    const s = newState();
    expect(stateMatches(s, s)).toBe(true);
    expect(stateMatches(`${s}x`, s)).toBe(false);
    expect(stateMatches(s.slice(1), s)).toBe(false);
    expect(stateMatches(newState(), s)).toBe(false);
    expect(stateMatches('', s)).toBe(false);
    expect(stateMatches(null, s)).toBe(false);
    expect(stateMatches(undefined, s)).toBe(false);
  });
});

describe('safeReturnTo', () => {
  it('keeps DeshMap’s own screens', () => {
    for (const ok of ['/', '/following', '/me', '/?place=U-166&pane=stories', '/w/C-1', '/place/U-166']) expect(safeReturnTo(ok), ok).toBe(ok);
  });

  it('refuses anything that could leave the site or reach an address', () => {
    for (const bad of [
      'https://elsewhere.example.com/',
      '//elsewhere.example.com',
      '/\\elsewhere.example.com',
      '\\\\elsewhere.example.com',
      '/%2F%2Felsewhere.example.com',
      'javascript:alert(1)',
      'following',
      '',
      ' /me',
      '/me\n',
      '/me#join=done',
      '/api/auth/ways',
      '/API/auth/ways',
      '/auth/facebook/callback',
      '/./../me',
      `/${'a'.repeat(600)}`,
      42,
      null,
      undefined,
    ]) {
      expect(safeReturnTo(bad), String(bad)).toBeNull();
    }
  });
});

describe('the flow cookie', () => {
  const key = randomBytes(32);
  const now = new Date('2026-12-25T10:00:00Z');
  const flow = { state: newState(), purpose: 'join' as const, returnTo: '/following', accountId: null };

  it('reads back what was written', () => {
    expect(readFlow(flowValue(flow, { key, now }), { key, now })).toEqual(flow);
    const add = { ...flow, purpose: 'add' as const, accountId: 'AbCdEfGhIjKlMnOpQrStUv' };
    expect(readFlow(flowValue(add, { key, now }), { key, now })).toEqual(add);
  });

  it('is refused changed, under another key, ended or too long', () => {
    const value = flowValue(flow, { key, now });
    const [payload, sig] = value.split('.');
    const changed = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url').toString()), r: '//elsewhere.example.com' })).toString('base64url');
    expect(readFlow(`${changed}.${sig}`, { key, now })).toBeNull();
    expect(readFlow(value, { key: randomBytes(32), now })).toBeNull();
    expect(readFlow(value, { key, now: new Date(now.getTime() + FLOW_SECONDS * 1000 + 1000) })).toBeNull();
    expect(readFlow(value, { key, now: new Date(now.getTime() + FLOW_SECONDS * 1000 - 1000) })).toEqual(flow);
    expect(readFlow(`${value}${'x'.repeat(2000)}`, { key, now })).toBeNull();
    expect(readFlow(undefined, { key, now })).toBeNull();
    expect(readFlow('', { key, now })).toBeNull();
    expect(readFlow('abc', { key, now })).toBeNull();
    expect(FLOW_SECONDS).toBe(600);
  });

  it('cannot be read as a join proof, nor a join proof as a flow', async () => {
    const { joinProofValue, readJoinProof } = await import('./join-proof');
    const value = flowValue(flow, { key, now });
    expect(readJoinProof(value, { key, now })).toBeNull();
    const proof = joinProofValue({ way: 'facebook', mark: 'A'.repeat(43), masked: null, locked: new Uint8Array([1, 2, 3]) }, { key, now });
    expect(readFlow(proof, { key, now })).toBeNull();
  });
});

describe('facebookIdentity', () => {
  it('exchanges the code, checks the token with the app token and gives the app-scoped id', async () => {
    const fake = fakeFetch(tokenAnswer('E2EFAKEFBTOKEN-abc'), debugAnswer({}));
    const result = await facebookIdentity('code-1', { config, redirectUri: REDIRECT, fetch: fake.fn });
    expect(result).toEqual({ ok: true, userId: USER });
    expect(fake.calls).toHaveLength(2);
    const [exchange, check] = fake.calls;
    expect(exchange.origin + exchange.pathname).toBe('http://127.0.0.1:9/v27.0/oauth/access_token');
    expect(Object.fromEntries(exchange.searchParams)).toEqual({ client_id: APP_ID, redirect_uri: REDIRECT, client_secret: SECRET, code: 'code-1' });
    expect(check.origin + check.pathname).toBe('http://127.0.0.1:9/v27.0/debug_token');
    expect(Object.fromEntries(check.searchParams)).toEqual({ input_token: 'E2EFAKEFBTOKEN-abc', access_token: `${APP_ID}|${SECRET}` });
  });

  it('refuses a token issued for another app', async () => {
    const fake = fakeFetch(tokenAnswer(), debugAnswer({ app_id: '900000000000002' }));
    expect(await facebookIdentity('c', { config, redirectUri: REDIRECT, fetch: fake.fn })).toEqual({ ok: false, why: 'other_app' });
  });

  it('refuses a token that is not valid, not a person’s, or names no proper id', async () => {
    for (const [data, why] of [
      [{ is_valid: false }, 'not_valid'],
      [{ is_valid: 'true' }, 'not_valid'],
      [{ type: 'PAGE' }, 'not_valid'],
      [{ user_id: undefined }, 'bad_id'],
      [{ user_id: '0123' }, 'bad_id'],
      [{ user_id: '12a' }, 'bad_id'],
      [{ app_id: undefined }, 'other_app'],
    ] as const) {
      const fake = fakeFetch(tokenAnswer(), debugAnswer(data));
      expect(await facebookIdentity('c', { config, redirectUri: REDIRECT, fetch: fake.fn }), JSON.stringify(data)).toEqual({ ok: false, why });
    }
  });

  it('keeps Facebook’s error words and the secret out of its answer and out of the log', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cases: [Answer[], string][] = [
      [[fbError('<b>This authorization code has been used.</b>')], 'exchange'],
      [[{ status: 200, body: { token_type: 'bearer' } }], 'exchange'],
      [[{ status: 200, body: 'not json at all' }], 'exchange'],
      [[tokenAnswer(), fbError('<script>alert(1)</script> Invalid OAuth access token')], 'check'],
      [[tokenAnswer(), { status: 200, body: { nodata: true } }], 'check'],
      [['throw'], 'network'],
      [[tokenAnswer(), 'throw'], 'network'],
    ];
    for (const [answers, why] of cases) {
      const fake = fakeFetch(...answers);
      const result = await facebookIdentity('c', { config, redirectUri: REDIRECT, fetch: fake.fn });
      expect(result).toEqual({ ok: false, why });
      expect(JSON.stringify(result)).not.toContain(SECRET);
    }
    for (const spy of [log, warn, error]) expect(spy).not.toHaveBeenCalled();
  });

  it('does not call Facebook for a code in no sane shape', async () => {
    for (const code of ['', 'a b', 'x'.repeat(3000), 'é']) {
      const fake = fakeFetch(tokenAnswer(), debugAnswer({}));
      expect(await facebookIdentity(code, { config, redirectUri: REDIRECT, fetch: fake.fn })).toEqual({ ok: false, why: 'exchange' });
      expect(fake.calls).toHaveLength(0);
    }
  });

  it('gives up on a slow answer', async () => {
    const slow = (async (_url: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'TimeoutError'))))) as typeof fetch;
    const result = await facebookIdentity('c', { config, redirectUri: REDIRECT, fetch: slow, timeoutMs: 50 });
    expect(result).toEqual({ ok: false, why: 'network' });
  });
});
