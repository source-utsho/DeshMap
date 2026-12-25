import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Account } from '../auth/session';

// Who may post (docs/specs/network-3-posts, C1): a signed-in member, unless their account or this
// device is blocked. The session and the device are mocked; which of the two is asked first does
// not matter, the answer does.

let account: Account | null;
let device: { identityId: string; createdAt: Date; blocked: boolean } | null;
vi.mock('../auth/session', () => ({ currentAccount: async () => account }));
vi.mock('../identity', () => ({ currentIdentity: async () => device }));
const { memberTag } = await import('./mark');
const { limitReached, ofAnother, requireMember } = await import('./member');

const member = (blocked = false): Account => ({ accountId: 'acct-e2e', displayName: 'e2e', createdAt: '2026-12-25T00:00:00.000Z', blocked });
const phone = (blocked = false) => ({ identityId: 'dev-e2e', createdAt: new Date(0), blocked });
const from = (by?: string) => new Request('https://deshmap.invalid/api/posts', { headers: by === undefined ? {} : { 'x-deshmap-member': by } });
async function refusal(request?: Request) {
  const answer = await requireMember(request);
  if (!(answer instanceof Response)) throw new Error('not refused');
  return { status: answer.status, type: (await answer.json()).type };
}

beforeEach(() => {
  account = member();
  device = null;
});

describe('requireMember', () => {
  it('gives the signed-in member, on a device DeshMap has never seen or on one it knows', async () => {
    expect(await requireMember()).toEqual(member());
    device = phone();
    expect(await requireMember()).toEqual(member());
  });

  it('refuses somebody who is not signed in: 401 signed_out, whatever the device', async () => {
    account = null;
    expect(await refusal()).toEqual({ status: 401, type: 'signed_out' });
    device = phone(true);
    expect(await refusal()).toEqual({ status: 401, type: 'signed_out' });
  });

  it('refuses a blocked member, and any member on a blocked device: 403 blocked', async () => {
    account = member(true);
    expect(await refusal()).toEqual({ status: 403, type: 'blocked' });
    account = member();
    device = phone(true);
    expect(await refusal()).toEqual({ status: 403, type: 'blocked' });
  });

  it('refuses what another member has written, when the screen says whose it is: 409 another_member, after the others', async () => {
    const mine = memberTag('acct-e2e');
    for (const request of [undefined, from(), from(mine)]) expect(await requireMember(request)).toEqual(member());
    for (const other of [memberTag('acct-other'), 'acct-e2e', '', `${mine} `.repeat(2)]) expect(await refusal(from(other)), other).toEqual({ status: 409, type: 'another_member' });
    account = member(true);
    expect(await refusal(from('x'))).toEqual({ status: 403, type: 'blocked' });
    account = null;
    expect(await refusal(from('x'))).toEqual({ status: 401, type: 'signed_out' });
  });
});

describe('ofAnother', () => {
  // POST /api/contrib takes the answer to "Is this the site?" from anybody, and a member's own only from them.
  it('is what a member has sent, once somebody else is signed in or nobody is', () => {
    const mine = memberTag('acct-e2e');
    expect([ofAnother(from(mine), member()), ofAnother(from(memberTag('acct-other')), member()), ofAnother(from(mine), null)]).toEqual([false, true, true]);
  });

  it('is nothing that does not say whose it is', () => {
    expect([ofAnother(from(), member()), ofAnother(from(), null)]).toEqual([false, false]);
  });
});

describe('limitReached', () => {
  it('names the limit and says in how many seconds the member can go on', async () => {
    const answer = limitReached('posts_per_day', 7_201);
    expect(answer.status).toBe(429);
    expect(answer.headers.get('retry-after')).toBe('7201');
    expect(answer.headers.get('cache-control')).toBe('no-store');
    expect(await answer.json()).toMatchObject({ type: 'posts_per_day', status: 429, retryAfter: 7_201 });
  });
});
