import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Way } from '@/lib/auth/contact';

// What GET /api/auth/ways lists, with the engine, the settings and the session mocked: the daily
// stop itself is proved in src/lib/auth/code.int.test.ts against the test database, so no test sets
// the live app.send_count (cards/00-waves.md, rules for tests).
const stoppedWays = vi.fn<() => Promise<('mobile' | 'email')[]>>();
const waysSetUp = vi.fn<() => Way[]>();
vi.mock('@/lib/db', () => ({ sql: undefined }));
vi.mock('@/lib/auth/code', () => ({ stoppedWays: () => stoppedWays() }));
vi.mock('@/lib/auth/send', () => ({ waysSetUp: () => waysSetUp() }));
vi.mock('@/lib/auth/session', () => ({ currentAccount: async () => null }));
vi.mock('@/lib/auth/join-proof', () => ({ readJoinCookie: async () => null }));
const { GET } = await import('./route');

beforeEach(() => {
  vi.stubEnv('DESHMAP_NET_SIGNUP', 'on');
  stoppedWays.mockReset();
  waysSetUp.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('GET /api/auth/ways', () => {
  it('lists a way at its daily stop as stopped, and keeps offering it in ways', async () => {
    waysSetUp.mockReturnValue(['mobile', 'email', 'facebook']);
    stoppedWays.mockResolvedValue(['mobile']);
    const r = await GET();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ways: ['mobile', 'email', 'facebook'], stopped: ['mobile'], signedIn: false, joining: false });
  });

  it('stopped holds only ways set up here', async () => {
    waysSetUp.mockReturnValue(['email']);
    stoppedWays.mockResolvedValue(['mobile', 'email']);
    expect(await (await GET()).json()).toEqual({ ways: ['email'], stopped: ['email'], signedIn: false, joining: false });
  });

  it('no way set up: nothing stopped, no count read', async () => {
    waysSetUp.mockReturnValue([]);
    expect(await (await GET()).json()).toEqual({ ways: [], stopped: [], signedIn: false, joining: false });
    expect(stoppedWays).not.toHaveBeenCalled();
  });

  it('switch off: 404', async () => {
    vi.stubEnv('DESHMAP_NET_SIGNUP', 'off');
    expect((await GET()).status).toBe(404);
  });
});
