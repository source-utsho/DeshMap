import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BALANCE_ASK_EVERY_MS, BALANCE_TIMEOUT_MS, LOW_BALANCE_TAKA, balanceTrouble, signupNotices, transportKind, type SignupCounts } from './counts';
import { ALPHASMS_BALANCE_URL } from './send/alphasms';

const counts = (over: Partial<SignupCounts> = {}): SignupCounts => ({
  accounts: { mobile: { today: 0, total: 0 }, email: { today: 0, total: 0 }, facebook: { today: 0, total: 0 }, passkey: { today: 0, total: 0 } },
  sends: [],
  stops: [
    { way: 'mobile', transport: 'alphasms', sentToday: 2, max: 5000, stopped: false },
    { way: 'email', transport: 'postmark', sentToday: 0, max: 20000, stopped: false },
  ],
  preview: [],
  troubles: [],
  ...over,
});

describe('transportKind', () => {
  it('tells a sender that sends out from the preview and test ones', () => {
    expect(transportKind('screen')).toBe('preview');
    expect(transportKind('file')).toBe('test');
    expect(transportKind('postmark')).toBe('real');
    expect(transportKind('alphasms')).toBe('real');
  });
});

describe('signupNotices', () => {
  it('says nothing when every way sends out and none is stopped', () => {
    expect(signupNotices(counts())).toEqual([]);
  });

  it('warns first that codes are shown on screen, for those ways', () => {
    const n = signupNotices(counts({ preview: ['mobile'], stops: [{ way: 'mobile', transport: 'screen', sentToday: 9, max: 9, stopped: true }] }));
    expect(n[0]).toEqual({ kind: 'preview', ways: ['mobile'] });
    expect(n).toContainEqual({ kind: 'stopped', way: 'mobile', max: 9 });
  });

  it('names each way whose daily stop is reached, also a way set to 0', () => {
    const n = signupNotices(
      counts({
        stops: [
          { way: 'mobile', transport: 'alphasms', sentToday: 5000, max: 5000, stopped: true },
          { way: 'email', transport: 'postmark', sentToday: 0, max: 0, stopped: true },
        ],
      }),
    );
    expect(n).toEqual([
      { kind: 'stopped', way: 'mobile', max: 5000 },
      { kind: 'stopped', way: 'email', max: 0 },
    ]);
  });

  it('passes on what a sender reported, after the preview and stop lines', () => {
    const n = signupNotices(
      counts({
        preview: ['email'],
        troubles: [
          { way: 'mobile', transport: 'alphasms', reason: 'balance_low', balance: 150, min: 200 },
          { way: 'email', transport: 'postmark', reason: 'not_known', count: 3 },
        ],
      }),
    );
    expect(n).toEqual([
      { kind: 'preview', ways: ['email'] },
      { kind: 'trouble', way: 'mobile', transport: 'alphasms', reason: 'balance_low', balance: 150, min: 200 },
      { kind: 'trouble', way: 'email', transport: 'postmark', reason: 'not_known', count: 3 },
    ]);
  });
});

// The console's balance line (C15 items 2 and 5), against a fake fetch: the real service is never
// called. Each case asks at its own instant, a minute or more from the others, past the cache.
describe('balanceTrouble', () => {
  const key = `test-${randomBytes(12).toString('hex')}`;
  const alpha = { DESHMAP_SMS_TRANSPORT: 'alphasms', DESHMAP_ALPHASMS_KEY: key };
  let clock = 1_000_000_000_000;
  const next = () => (clock += 10 * BALANCE_ASK_EVERY_MS);
  let logged: string[] = [];
  beforeEach(() => {
    logged = [];
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => void logged.push(args.map(String).join(' ')));
    }
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
  function answering(status: number, body: unknown) {
    const calls: string[] = [];
    const fn = (async (url: string | URL | Request) => {
      calls.push(String(url));
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    return { fn, calls };
  }

  it('is never asked when the text sender is not alphasms', async () => {
    const fake = answering(200, { error: 0, data: { balance: '1' } });
    for (const env of [{}, { DESHMAP_SMS_TRANSPORT: 'screen', DESHMAP_ALPHASMS_KEY: key }, { DESHMAP_SMS_TRANSPORT: 'file' }]) {
      expect(await balanceTrouble(env, { fetch: fake.fn, now: next() })).toBeNull();
    }
    expect(fake.calls).toEqual([]);
  });

  it('says "balance low" under the threshold, and nothing at or over it', async () => {
    expect(LOW_BALANCE_TAKA).toBe(200);
    expect(await balanceTrouble(alpha, { fetch: answering(200, { error: 0, data: { balance: '199.60' } }).fn, now: next() })).toEqual({
      way: 'mobile',
      transport: 'alphasms',
      reason: 'balance_low',
      balance: 199.6,
      min: LOW_BALANCE_TAKA,
    });
    expect(await balanceTrouble(alpha, { fetch: answering(200, { error: 0, data: { balance: 200 } }).fn, now: next() })).toBeNull();
  });

  it('says "not authorised" only for a refused key; any other failure is "balance not known", never a broken account', async () => {
    expect(await balanceTrouble(alpha, { fetch: answering(200, { error: 405, msg: key }).fn, now: next() })).toEqual({ way: 'mobile', transport: 'alphasms', reason: 'not_authorised' });
    const failures: [number, unknown][] = [
      [200, { error: 417 }],
      [200, { error: 400 }],
      [200, { error: 0, data: { balance: 'lots' } }],
      [502, 'bad gateway'],
      [200, 'not json'],
    ];
    for (const [status, body] of failures) {
      expect(await balanceTrouble(alpha, { fetch: answering(status, body).fn, now: next() })).toEqual({ way: 'mobile', transport: 'alphasms', reason: 'balance_not_known' });
    }
    const down = (async () => {
      throw new TypeError(`fetch failed ${key}`);
    }) as typeof fetch;
    expect(await balanceTrouble(alpha, { fetch: down, now: next() })).toEqual({ way: 'mobile', transport: 'alphasms', reason: 'balance_not_known' });
    const broken = (() => {
      throw new Error(key);
    }) as unknown as typeof fetch;
    expect(await balanceTrouble(alpha, { fetch: broken, now: next() })).toEqual({ way: 'mobile', transport: 'alphasms', reason: 'balance_not_known' });
    // Set to alphasms with no key: not known either, and nothing is asked.
    expect(await balanceTrouble({ DESHMAP_SMS_TRANSPORT: 'alphasms' }, { fetch: down, now: next() })).toEqual({ way: 'mobile', transport: 'alphasms', reason: 'balance_not_known' });
    for (const line of logged) expect(line).not.toContain(key);
  });

  it(`gives up after ${BALANCE_TIMEOUT_MS} ms and says "balance not known"`, async () => {
    expect(BALANCE_TIMEOUT_MS).toBe(2_000);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const hang = ((_url: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      })) as typeof fetch;
    let settled = false;
    const result = balanceTrouble(alpha, { fetch: hang, now: next() }).finally(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(BALANCE_TIMEOUT_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toEqual({ way: 'mobile', transport: 'alphasms', reason: 'balance_not_known' });
  });

  it('asks at most once a minute, and the answer holds no key', async () => {
    const fake = answering(200, { error: 0, data: { balance: '12.5' } });
    const at = next();
    const [a, b] = await Promise.all([balanceTrouble(alpha, { fetch: fake.fn, now: at }), balanceTrouble(alpha, { fetch: fake.fn, now: at + 1 })]);
    expect(await balanceTrouble(alpha, { fetch: fake.fn, now: at + BALANCE_ASK_EVERY_MS - 1 })).toEqual(a);
    expect(fake.calls).toEqual([ALPHASMS_BALANCE_URL]);
    expect(b).toEqual(a);
    expect(JSON.stringify(a)).not.toContain(key);
    await balanceTrouble(alpha, { fetch: fake.fn, now: at + BALANCE_ASK_EVERY_MS });
    expect(fake.calls).toHaveLength(2);
    for (const line of logged) expect(line).not.toContain(key);
  });
});
