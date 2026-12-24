import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';
import type { RequestResult } from '@/lib/auth/code';

// The address's mapping from the engine's answer to the HTTP answer, with the engine mocked: the
// daily stop itself is proved in src/lib/auth/code.int.test.ts against the test database, so no
// test sets the live app.send_count (cards/00-waves.md, rules for tests). The per-IP limit
// (guardWrite) is the database's and is mocked out; the own-page check and the body are real.
const requestCode = vi.fn<(way: string, to: string) => Promise<RequestResult>>();
vi.mock('@/lib/db', () => ({ sql: undefined }));
vi.mock('@/lib/auth/code', () => ({ requestCode: (way: string, to: string) => requestCode(way, to) }));
vi.mock('@/lib/contrib/http', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/contrib/http')>()),
  guardWrite: async () => null,
}));
const { POST } = await import('./route');

const send = (body: unknown) =>
  POST(
    new Request('http://127.0.0.1/api/auth/code/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
      body: JSON.stringify(body),
    }) as unknown as NextRequest,
  );

beforeEach(() => {
  vi.stubEnv('DESHMAP_NET_SIGNUP', 'on');
  requestCode.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('POST /api/auth/code/send answers', () => {
  it('a way at its daily stop: 503 stopped with the ways still open', async () => {
    requestCode.mockResolvedValue({ ok: false, why: 'stopped', open: ['email', 'facebook'] });
    const r = await send({ way: 'mobile', to: '01711111111' });
    expect(r.status).toBe(503);
    expect(r.headers.get('content-type')).toMatch(/^application\/problem\+json/);
    expect(await r.json()).toMatchObject({ type: 'stopped', status: 503, open: ['email', 'facebook'] });
    expect(requestCode).toHaveBeenCalledWith('mobile', '01711111111');
  });

  it('stopped with no way open: an empty list, not a missing one', async () => {
    requestCode.mockResolvedValue({ ok: false, why: 'stopped', open: [] });
    const r = await send({ way: 'email', to: 'e2e@example.com' });
    expect(r.status).toBe(503);
    expect((await r.json()).open).toEqual([]);
  });

  it('a sent code (and one whose outcome is not known, which the engine answers alike): 200', async () => {
    requestCode.mockResolvedValue({ ok: true });
    const r = await send({ way: 'email', to: 'e2e@example.com' });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true });
    requestCode.mockResolvedValue({ ok: true, shown: '123456' });
    expect(await (await send({ way: 'mobile', to: '01711111111' })).json()).toEqual({ ok: true, shown: '123456' });
  });

  it('the other refusals', async () => {
    const cases: [RequestResult, number, string, Record<string, unknown>?][] = [
      [{ ok: false, why: 'failed' }, 502, 'failed'],
      [{ ok: false, why: 'not_set_up' }, 400, 'not_set_up'],
      [{ ok: false, why: 'invalid' }, 422, 'invalid'],
      [{ ok: false, why: 'wait', retryAfterSec: 41.2 }, 429, 'wait', { retryAfter: 42 }],
      [{ ok: false, why: 'limited', retryAfterSec: 600 }, 429, 'limited', { retryAfter: 600 }],
    ];
    for (const [result, status, type, extra] of cases) {
      requestCode.mockResolvedValue(result);
      const r = await send({ way: 'email', to: 'e2e@example.com' });
      expect(r.status, type).toBe(status);
      expect(await r.json()).toMatchObject({ type, ...extra });
      if (extra) expect(r.headers.get('retry-after')).toBe(String(extra.retryAfter));
    }
  });
});
