import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// GET /api/auth/account: a member's own name, for the post sheet (network step 3, card 7), with the
// session and the switch mocked. The new name (PATCH) is in e2e/net2-ways-request.spec.ts, and that
// only DeshMap's own pages may read it in src/proxy.ts with all of /api/.
const currentAccount = vi.fn();
const postsLive = vi.fn<() => boolean>();
vi.mock('@/lib/db', () => ({ sql: undefined }));
vi.mock('@/lib/auth/session', () => ({ currentAccount: () => currentAccount() }));
vi.mock('@/lib/auth/accounts', () => ({ renameAccount: vi.fn() }));
vi.mock('@/lib/posts/live', () => ({ postsLive: () => postsLive() }));
const { GET } = await import('./route');

beforeEach(() => {
  postsLive.mockReturnValue(true);
  currentAccount.mockReset();
});
afterEach(() => vi.clearAllMocks());

describe('GET /api/auth/account', () => {
  it('tells a member their own name, a tag that is not their account’s id, and nothing more; and nobody keeps it', async () => {
    currentAccount.mockResolvedValue({ accountId: 'AbCdEfGhIjKlMnOpQrStUv', displayName: 'e2e রিনা', blocked: false });
    const answer = await GET();
    expect(answer.status).toBe(200);
    expect(answer.headers.get('cache-control')).toBe('private, no-store');
    const said = await answer.json();
    expect(said).toEqual({ displayName: 'e2e রিনা', member: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/) });
    expect(said.member).not.toContain('AbCdEf');
  });

  it('tells a visitor that nobody is signed in', async () => {
    currentAccount.mockResolvedValue(null);
    const answer = await GET();
    expect(answer.status).toBe(401);
    expect(await answer.json()).toMatchObject({ type: 'signed_out' });
  });

  it('is not there while posts are off, and asks for no session', async () => {
    postsLive.mockReturnValue(false);
    expect((await GET()).status).toBe(404);
    expect(currentAccount).not.toHaveBeenCalled();
  });
});
