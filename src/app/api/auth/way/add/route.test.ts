import type { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The per-account limit on adding and removing ways (LIMITS.wayAccount, card C15 item 32): it counts
// only adds that got past the code, and removes; a wrong code (counted on the code itself already),
// a code gone, a refusal before the code was looked at: none of them is counted, so failed tries
// never stop a member removing a way. The engine and the counter are mocked.
const hits = new Map<string, number>();
const rateLimit = vi.fn(async (rule: { bucket: string; key: string; limit: number }) => {
  const k = `${rule.bucket}|${rule.key}`;
  const n = (hits.get(k) ?? 0) + 1;
  hits.set(k, n);
  return { allowed: n <= rule.limit, hits: n, remaining: 0, resetAt: new Date(), retryAfterSec: n <= rule.limit ? 0 : 60 };
});
const giveBackHit = vi.fn(async (rule: { bucket: string; key: string }) => {
  const k = `${rule.bucket}|${rule.key}`;
  hits.set(k, Math.max(0, (hits.get(k) ?? 0) - 1));
});
type Checked = { ok: true; sealed: unknown } | { ok: false; why: 'wrong_code' | 'code_gone' | 'not_set_up' | 'invalid'; triesLeft?: number };
const checkCode = vi.fn<() => Promise<Checked>>();
const addWay = vi.fn<() => Promise<{ ok: true; wayId: number } | { ok: false; reason: string }>>();
let account: { accountId: string; blocked: boolean } | null = null;
vi.mock('@/lib/db', () => ({ sql: undefined }));
vi.mock('@/lib/http/rate-limit', () => ({ rateLimit: (r: never) => rateLimit(r), giveBackHit: (r: never) => giveBackHit(r) }));
vi.mock('@/lib/auth/code', () => ({ checkCode: () => checkCode() }));
vi.mock('@/lib/auth/send', () => ({ senderFor: () => ({}) }));
vi.mock('@/lib/auth/session', () => ({ currentAccount: async () => account }));
vi.mock('@/lib/auth/ways', () => ({ MAX_WAYS: 5, addWay: () => addWay(), takeBackWay: async () => false, waysOf: async () => [{ wayId: 5, way: 'email', masked: 'e•••@example.com' }], removeWay: async () => 'ok' }));
const { POST } = await import('./route');
const { DELETE } = await import('../[id]/route');
const { LIMITS } = await import('@/lib/contrib/limits');

const ACCOUNT = 'acct-e2e-way';
const counted = () => hits.get(`${LIMITS.wayAccount.bucket}|${ACCOUNT}`) ?? 0;
const add = () =>
  POST(
    new Request('http://127.0.0.1/api/auth/way/add', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', origin: 'http://127.0.0.1' },
      body: JSON.stringify({ way: 'email', to: 'e2e@example.com', code: '123456' }),
    }) as unknown as NextRequest,
  );
const remove = () =>
  DELETE(new Request('http://127.0.0.1/api/auth/way/5', { method: 'DELETE', headers: { 'sec-fetch-site': 'same-origin', origin: 'http://127.0.0.1' } }) as unknown as NextRequest, {
    params: Promise.resolve({ id: '5' }),
  });

beforeEach(() => {
  vi.stubEnv('DESHMAP_NET_SIGNUP', 'on');
  // The requests below come from this test's own origin, whatever the settings loaded say.
  vi.stubEnv('DESHMAP_ORIGIN', 'http://127.0.0.1');
  hits.clear();
  rateLimit.mockClear();
  giveBackHit.mockClear();
  checkCode.mockReset();
  addWay.mockReset();
  account = { accountId: ACCOUNT, blocked: false };
});
afterEach(() => vi.unstubAllEnvs());

describe('LIMITS.wayAccount counts adds past the code and removes only', () => {
  it('a wrong code, a code gone or an invalid one is not counted', async () => {
    checkCode.mockResolvedValueOnce({ ok: false, why: 'wrong_code', triesLeft: 4 });
    expect((await add()).status).toBe(422);
    checkCode.mockResolvedValueOnce({ ok: false, why: 'code_gone' });
    expect((await add()).status).toBe(410);
    checkCode.mockResolvedValueOnce({ ok: false, why: 'invalid' });
    expect((await add()).status).toBe(422);
    expect(counted()).toBe(0);
  });

  it('a blocked member’s try is not counted either', async () => {
    account = { accountId: ACCOUNT, blocked: true };
    expect((await add()).status).toBe(403);
    expect(counted()).toBe(0);
    expect(checkCode).not.toHaveBeenCalled();
  });

  it('an add past the code counts, whether the way was added or belongs to another account', async () => {
    checkCode.mockResolvedValue({ ok: true, sealed: {} });
    addWay.mockResolvedValueOnce({ ok: true, wayId: 5 });
    expect((await add()).status).toBe(201);
    addWay.mockResolvedValueOnce({ ok: false, reason: 'way_taken' });
    expect((await add()).status).toBe(409);
    expect(counted()).toBe(2);
  });

  it('a remove counts', async () => {
    expect((await remove()).status).toBe(204);
    expect(counted()).toBe(1);
  });

  it('a hundred wrong codes leave the member free to remove a way', async () => {
    checkCode.mockResolvedValue({ ok: false, why: 'wrong_code', triesLeft: 1 });
    for (let i = 0; i < 100; i++) await add();
    expect((await remove()).status).toBe(204);
  });

  it('a full bucket refuses before the code is used up', async () => {
    hits.set(`${LIMITS.wayAccount.bucket}|${ACCOUNT}`, LIMITS.wayAccount.limit);
    expect((await add()).status).toBe(429);
    expect(checkCode).not.toHaveBeenCalled();
  });
});
