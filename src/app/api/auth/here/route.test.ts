import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// GET /api/auth/here (card C15 item 37): whether "Keep my area where I am" is still on for the
// member signed in here, asked by a tab's sender before it reads a position after it was hidden or
// asleep, or on every read where the browser has no BroadcastChannel. Only `{ on }`: no place, no
// time, no position; never kept in a cache. The session and the store are mocked.
type Account = { accountId: string; displayName: string; createdAt: string; blocked: boolean } | null;
let account: Account = null;
const hereOf = vi.fn(async () => ({ on: true, place: { placeId: 'U-1', tier: 'upazila', nameBn: 'ক', nameEn: 'K' }, setAt: '2026-12-25T00:00:00.000Z' }));
vi.mock('@/lib/db', () => ({ sql: undefined }));
vi.mock('@/lib/auth/session', () => ({ currentAccount: async () => account }));
vi.mock('@/lib/auth/area', () => ({ hereOf: () => hereOf(), setHere: vi.fn() }));
const { GET } = await import('./route');

const member = (blocked = false): Account => ({ accountId: 'acct-e2e', displayName: 'e2e', createdAt: '2026-12-25T00:00:00.000Z', blocked });

beforeEach(() => {
  vi.stubEnv('DESHMAP_NET_SIGNUP', 'on');
  account = null;
  hereOf.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe('GET /api/auth/here', () => {
  it('a member with it on: { on: true } and nothing else, not cached', async () => {
    account = member();
    const r = await GET();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ on: true });
    expect(r.headers.get('cache-control')).toBe('no-store');
  });

  it('a member with it off: { on: false }', async () => {
    account = member();
    hereOf.mockResolvedValueOnce({ on: false, place: null, setAt: null } as never);
    expect(await (await GET()).json()).toEqual({ on: false });
  });

  it('a blocked member: { on: false } (positions are refused anyway), the store not read', async () => {
    account = member(true);
    expect(await (await GET()).json()).toEqual({ on: false });
    expect(hereOf).not.toHaveBeenCalled();
  });

  it('signed out: 401 signed_out', async () => {
    const r = await GET();
    expect(r.status).toBe(401);
    expect((await r.json()).type).toBe('signed_out');
  });

  it('switch off: 404', async () => {
    vi.stubEnv('DESHMAP_NET_SIGNUP', 'off');
    expect((await GET()).status).toBe(404);
  });
});
