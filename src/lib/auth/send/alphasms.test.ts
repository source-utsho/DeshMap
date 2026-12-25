import { randomBytes, randomInt } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ALPHASMS_BALANCE_URL,
  ALPHASMS_SEND_URL,
  ALPHASMS_TIMEOUT_MS,
  alphaBalance,
  alphaNumber,
  alphaReason,
  alphasmsSender,
} from './alphasms';
import { senderFor, waysSetUp } from './index';
import { codeMessage, oneSmsSegment } from './message';

// Alpha SMS (api.sms.net.bd) is proved against a fake fetch only: nothing here reaches the real
// service. The key and the number are made at random for each run.
const key = `test-${randomBytes(12).toString('hex')}`;
const local = `017${String(randomInt(0, 1e8)).padStart(8, '0')}`;
const to = `+88${local}`;
const code = String(randomInt(100000, 1000000));
const env = { DESHMAP_ALPHASMS_KEY: key, DESHMAP_ORIGIN: 'https://deshmap.example.com' };
const message = codeMessage('mobile', to, code, env);
const deps = (fetch: typeof globalThis.fetch, e: Record<string, string | undefined> = env) => ({ env: e, now: new Date(), fetch });

function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    return new Response(text, { status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { fn, calls };
}

/** Every line written to the console while a test runs, as one string per call. */
let logged: string[] = [];
beforeEach(() => {
  logged = [];
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      logged.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a) ?? String(a))).join(' '));
    });
  }
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function expectNothingPrivateLogged() {
  for (const line of logged) {
    expect(line).not.toContain(key);
    expect(line).not.toContain(local.slice(1));
    expect(line).not.toContain(code);
    expect(line).not.toContain('DeshMap code');
  }
}

describe('the alphasms sender: settings', () => {
  it('serves the mobile way and is set up with its key only', () => {
    expect(alphasmsSender.transport).toBe('alphasms');
    expect(alphasmsSender.ways).toEqual(['mobile']);
    expect(alphasmsSender.setUp(env)).toBe(true);
    expect(alphasmsSender.setUp({ DESHMAP_ALPHASMS_KEY: '  ' })).toBe(false);
    expect(alphasmsSender.setUp({ DESHMAP_ALPHASMS_SENDER: 'DeshMap' })).toBe(false);
  });

  it('waysSetUp counts the mobile way with this transport only when the key is there', () => {
    const base = { DESHMAP_CONTACT_KEY: randomBytes(32).toString('hex'), DESHMAP_SMS_TRANSPORT: 'alphasms', DESHMAP_ORIGIN: env.DESHMAP_ORIGIN };
    expect(waysSetUp(base)).toEqual([]);
    expect(waysSetUp({ ...base, DESHMAP_ALPHASMS_KEY: key })).toEqual(['mobile']);
    expect(senderFor('mobile', { ...base, DESHMAP_ALPHASMS_KEY: key })).toBe(alphasmsSender);
    expect(senderFor('email', { ...base, DESHMAP_EMAIL_TRANSPORT: 'alphasms', DESHMAP_ALPHASMS_KEY: key })).toBeNull();
    expect(waysSetUp({ DESHMAP_SMS_TRANSPORT: 'alphasms', DESHMAP_ALPHASMS_KEY: key })).toEqual([]);
  });

  it('the number goes as 8801…; anything else is not a number it sends to', () => {
    expect(alphaNumber(to)).toBe(`88${local}`);
    expect(alphaNumber(local)).toBeNull();
    expect(alphaNumber('+44171234567')).toBeNull();
    expect(alphaNumber('')).toBeNull();
  });

  it('the text it sends is one segment', () => {
    expect(oneSmsSegment(message.text)).toBe(true);
  });
});

describe('the alphasms sender: sending', () => {
  it('sends one POST with a form body; the key is in the body and in no address or header', async () => {
    const fake = fakeFetch(200, { error: 0, msg: 'Request successfully submitted', data: { request_id: 1234 } });
    expect(await alphasmsSender.send(message, deps(fake.fn))).toEqual({ ok: true, id: '1234' });
    expect(fake.calls).toHaveLength(1);
    const { url, init } = fake.calls[0];
    expect(url).toBe(ALPHASMS_SEND_URL);
    expect(url).toBe('https://api.sms.net.bd/sendsms');
    expect(url).not.toContain(key);
    expect(url).not.toContain('?');
    expect(init.method).toBe('POST');
    const headers = new Headers(init.headers);
    expect(headers.get('content-type')).toBe('application/x-www-form-urlencoded');
    for (const [, value] of headers) expect(value).not.toContain(key);
    const form = new URLSearchParams(String(init.body));
    expect(Object.fromEntries(form)).toEqual({ api_key: key, msg: message.text, to: `88${local}` });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(logged).toEqual([]);
  });

  it('adds sender_id only when the setting names one', async () => {
    const fake = fakeFetch(200, { error: 0, msg: 'ok', data: { request_id: 77 } });
    await alphasmsSender.send(message, deps(fake.fn, { ...env, DESHMAP_ALPHASMS_SENDER: ' DeshMap ' }));
    expect(new URLSearchParams(String(fake.calls[0].init.body)).get('sender_id')).toBe('DeshMap');
  });

  it.each([
    [400, 'failed', 'bad_request'],
    [405, 'failed', 'not_authorised'],
    [413, 'failed', 'bad_sender'],
    [415, 'failed', 'too_long'],
    [416, 'refused', 'bad_number'],
    [417, 'failed', 'low_balance'],
    [420, 'refused', 'blocked'],
    [499, 'failed', 'provider_error'],
  ] as const)('error %i is %s (%s) and logs only the error number', async (error, why, reason) => {
    const fake = fakeFetch(200, { error, msg: `refused for ${local} with ${key}` });
    expect(await alphasmsSender.send(message, deps(fake.fn))).toEqual({ ok: false, why, reason });
    expect(alphaReason(error)).toBe(reason);
    expect(logged).toEqual([`[alphasms] send ${why}: ${reason} (error ${error})`]);
    expectNothingPrivateLogged();
  });

  it('an error code sent as a string is read the same', async () => {
    expect(await alphasmsSender.send(message, deps(fakeFetch(200, { error: '417', msg: 'x' }).fn))).toEqual({ ok: false, why: 'failed', reason: 'low_balance' });
  });

  it('an answer it cannot read is failed', async () => {
    const cases: [number, unknown, string][] = [
      [200, 'not json', 'bad_answer'],
      [200, { msg: 'no error field' }, 'bad_answer'],
      [500, 'oops', 'provider_error'],
      [503, { error: 0, data: { request_id: 5 } }, 'provider_error'],
    ];
    for (const [status, body, reason] of cases) {
      expect(await alphasmsSender.send(message, deps(fakeFetch(status, body).fn))).toEqual({ ok: false, why: 'failed', reason });
    }
    expect(logged).toContain('[alphasms] send failed: provider_error (http 500)');
    expectNothingPrivateLogged();
  });

  // The provider said it took the text (error 0) but gave no id to say which: it may well go, so
  // the code is kept and counted like one whose answer did not come (C15 item 7).
  it('a 200 with error 0 and no request_id is not known, not failed', async () => {
    for (const body of [{ error: 0, msg: 'ok' }, { error: 0, data: { request_id: '' } }, { error: '0', data: {} }]) {
      expect(await alphasmsSender.send(message, deps(fakeFetch(200, body).fn))).toEqual({ ok: false, why: 'not_known', reason: 'bad_answer' });
    }
    expect(logged).toEqual(Array(3).fill('[alphasms] send not_known: bad_answer'));
    expectNothingPrivateLogged();
  });

  it('no network is failed', async () => {
    const down = (async () => {
      throw new TypeError(`fetch failed ${key}`);
    }) as typeof fetch;
    expect(await alphasmsSender.send(message, deps(down))).toEqual({ ok: false, why: 'failed', reason: 'unreachable' });
    expect(logged).toEqual(['[alphasms] send failed: unreachable']);
  });

  // The text may still arrive after the 8 seconds: not known, so the engine keeps the code (C4 fix).
  it('no answer within 8 seconds is not known, not failed', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const hang = ((_url: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      })) as typeof fetch;
    let settled = false;
    const result = alphasmsSender.send(message, deps(hang)).finally(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(ALPHASMS_TIMEOUT_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toEqual({ ok: false, why: 'not_known', reason: 'timeout' });
    expect(ALPHASMS_TIMEOUT_MS).toBe(8_000);
    expect(logged).toEqual(['[alphasms] send not_known: timeout']);
  });

  it('an answer whose body does not come within 8 seconds is not known either', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const slowBody = ((_url: string | URL | Request, init?: RequestInit) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          init?.signal?.addEventListener('abort', () => controller.error(init.signal?.reason));
        },
      });
      return Promise.resolve(new Response(body, { status: 200, headers: { 'content-type': 'application/json' } }));
    }) as typeof fetch;
    const result = alphasmsSender.send(message, deps(slowBody));
    await vi.advanceTimersByTimeAsync(ALPHASMS_TIMEOUT_MS);
    expect(await result).toEqual({ ok: false, why: 'not_known', reason: 'timeout' });
  });

  it('sends nothing without its key, for another way or to a number it cannot read', async () => {
    const fake = fakeFetch(200, { error: 0, data: { request_id: 1 } });
    expect(await alphasmsSender.send(message, deps(fake.fn, {}))).toEqual({ ok: false, why: 'refused', reason: 'not_set_up' });
    expect(await alphasmsSender.send({ ...message, way: 'email' }, deps(fake.fn))).toEqual({ ok: false, why: 'refused', reason: 'not_set_up' });
    expect(await alphasmsSender.send({ ...message, to: 'nonsense' }, deps(fake.fn))).toEqual({ ok: false, why: 'refused', reason: 'bad_number' });
    expect(fake.calls).toHaveLength(0);
    expectNothingPrivateLogged();
  });
});

describe('alphaBalance', () => {
  it('asks by POST with the key in the body and reads the balance in taka', async () => {
    const fake = fakeFetch(200, { error: 0, msg: 'Success', data: { balance: '1520.4000' } });
    expect(await alphaBalance({ env, fetch: fake.fn })).toEqual({ ok: true, balance: 1520.4 });
    const { url, init } = fake.calls[0];
    expect(url).toBe(ALPHASMS_BALANCE_URL);
    expect(url).toBe('https://api.sms.net.bd/user/balance/');
    expect(url).not.toContain(key);
    expect(init.method).toBe('POST');
    expect(Object.fromEntries(new URLSearchParams(String(init.body)))).toEqual({ api_key: key });
    expect(logged).toEqual([]);
  });

  it('gives up after the time it is given, also while the body is being read (the console gives it 2 seconds)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const slowBody = ((_url: string | URL | Request, init?: RequestInit) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          init?.signal?.addEventListener('abort', () => controller.error(init.signal?.reason));
        },
      });
      return Promise.resolve(new Response(body, { status: 200, headers: { 'content-type': 'application/json' } }));
    }) as typeof fetch;
    let settled = false;
    const result = alphaBalance({ env, fetch: slowBody, timeoutMs: 2_000 }).finally(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(1_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toEqual({ ok: false, reason: 'timeout' });
  });

  it('tells a refused key from other failures, and logs no key', async () => {
    expect(await alphaBalance({ env, fetch: fakeFetch(200, { error: 405, msg: key }).fn })).toEqual({ ok: false, reason: 'not_authorised' });
    expect(await alphaBalance({ env, fetch: fakeFetch(200, { error: 0, data: { balance: 'lots' } }).fn })).toEqual({ ok: false, reason: 'bad_answer' });
    expect(await alphaBalance({ env, fetch: fakeFetch(502, 'bad gateway').fn })).toEqual({ ok: false, reason: 'provider_error' });
    const none = fakeFetch(200, {});
    expect(await alphaBalance({ env: {}, fetch: none.fn })).toEqual({ ok: false, reason: 'not_set_up' });
    expect(none.calls).toHaveLength(0);
    expectNothingPrivateLogged();
  });

  it('a balance below zero is not known, as a JSON number as well as a string', async () => {
    expect(await alphaBalance({ env, fetch: fakeFetch(200, { error: 0, data: { balance: -5 } }).fn })).toEqual({ ok: false, reason: 'bad_answer' });
    expect(await alphaBalance({ env, fetch: fakeFetch(200, { error: 0, data: { balance: '-5' } }).fn })).toEqual({ ok: false, reason: 'bad_answer' });
    expect(await alphaBalance({ env, fetch: fakeFetch(200, { error: 0, data: { balance: 0 } }).fn })).toEqual({ ok: true, balance: 0 });
  });
});

// The provider's page documents the balance as a GET with the key in the address. DeshMap asks by
// POST first (the key stays out of every address); only when the POST is answered with neither a
// balance nor "not authorised" does it ask once the documented way (card C15 item 18).
describe('alphaBalance: the documented GET, once', () => {
  /** A fake provider that answers POST and GET differently. */
  function provider(post: [number, unknown] | 'down', get: [number, unknown] | 'down') {
    const calls: { url: string; method: string; body: string }[] = [];
    const fn = (async (url: string | URL | Request, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push({ url: String(url), method, body: init?.body ? String(init.body) : '' });
      const answer = method === 'POST' ? post : get;
      // An error whose text names the address, as undici's do: it must not travel further.
      if (answer === 'down') throw new TypeError(`fetch failed: ${String(url)}`);
      const [status, body] = answer;
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    return { fn, calls };
  }
  const balance = (b: unknown): [number, unknown] => [200, { error: 0, msg: 'Success', data: { balance: b } }];

  it('asks by GET with the key in the query when the POST is answered without a balance', async () => {
    for (const post of [[200, { error: 0, msg: 'Success', data: {} }], [404, 'not found'], [405, '<html>method not allowed</html>'], [200, { error: 400 }], [200, 'not json']] as [number, unknown][]) {
      const fake = provider(post, balance('812.5000'));
      expect(await alphaBalance({ env, fetch: fake.fn }), JSON.stringify(post)).toEqual({ ok: true, balance: 812.5 });
      expect(fake.calls.map((c) => c.method)).toEqual(['POST', 'GET']);
      const get = new URL(fake.calls[1].url);
      expect(get.origin + get.pathname).toBe(ALPHASMS_BALANCE_URL);
      expect(get.searchParams.get('api_key')).toBe(key);
      expect(fake.calls[1].body).toBe('');
    }
  });

  it('asks past every cache, both times (C15 item 45)', async () => {
    const caches: (RequestCache | undefined)[] = [];
    const fn = (async (_url: string | URL | Request, init?: RequestInit) => {
      caches.push(init?.cache);
      const body = init?.method === 'POST' ? { error: 0, data: {} } : { error: 0, data: { balance: '5' } };
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    expect(await alphaBalance({ env, fetch: fn })).toEqual({ ok: true, balance: 5 });
    expect(caches).toEqual(['no-store', 'no-store']);
  });

  it('does not ask again after a balance, a refused key, no answer in time or no connection', async () => {
    const good = provider(balance('10'), balance('99'));
    expect(await alphaBalance({ env, fetch: good.fn })).toEqual({ ok: true, balance: 10 });
    const refused = provider([200, { error: 405 }], balance('99'));
    expect(await alphaBalance({ env, fetch: refused.fn })).toEqual({ ok: false, reason: 'not_authorised' });
    const down = provider('down', balance('99'));
    expect(await alphaBalance({ env, fetch: down.fn })).toEqual({ ok: false, reason: 'unreachable' });
    for (const fake of [good, refused, down]) expect(fake.calls.map((c) => c.method)).toEqual(['POST']);
  });

  it('answers what the GET answered when both fail, and a refused key on the GET is "not authorised"', async () => {
    expect(await alphaBalance({ env, fetch: provider([502, 'bad gateway'], [502, 'bad gateway']).fn })).toEqual({ ok: false, reason: 'provider_error' });
    expect(await alphaBalance({ env, fetch: provider([502, 'bad gateway'], [200, { error: 405 }]).fn })).toEqual({ ok: false, reason: 'not_authorised' });
    expect(await alphaBalance({ env, fetch: provider([502, 'bad gateway'], 'down').fn })).toEqual({ ok: false, reason: 'unreachable' });
  });

  it('the two asks together keep to the time given', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const calls: string[] = [];
    const slow = ((url: string | URL | Request, init?: RequestInit) => {
      calls.push(init?.method ?? 'GET');
      return new Promise<Response>((resolve, reject) => {
        const answer = () => resolve(new Response(JSON.stringify({ error: 0, data: {} }), { status: 200 }));
        const timer = setTimeout(answer, 1_500);
        init?.signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new DOMException('aborted', 'AbortError'));
        });
      });
    }) as typeof fetch;
    let settled = false;
    const result = alphaBalance({ env, fetch: slow, timeoutMs: 2_000 }).finally(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(1_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toEqual({ ok: false, reason: 'timeout' });
    expect(calls).toEqual(['POST', 'GET']);
  });

  it('no log line and no answer ever carries the key or the address', async () => {
    const cases = [
      provider([502, 'bad gateway'], 'down'),
      provider([200, { error: 0, data: {} }], [500, `oops ${key}`]),
      provider([200, { error: 0, data: {} }], [200, { error: 405, msg: `bad key ${key}` }]),
      provider([200, { error: 0, data: {} }], balance('5')),
    ];
    for (const fake of cases) {
      const answer = JSON.stringify(await alphaBalance({ env, fetch: fake.fn }));
      expect(answer).not.toContain(key);
      expect(answer).not.toContain('api.sms.net.bd');
      expect(answer).not.toContain('api_key');
    }
    for (const line of logged) {
      expect(line).not.toContain(key);
      expect(line).not.toContain('api.sms.net.bd');
      expect(line).not.toContain('api_key');
    }
  });
});
