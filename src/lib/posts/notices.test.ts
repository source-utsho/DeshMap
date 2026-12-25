import { afterEach, describe, expect, it, vi } from 'vitest';

// The link to "My page" (docs/specs/network-3-posts, C27): a visitor gets none, and none of their pages
// asks the database for it. What the database answers: ./notices.int.test.ts.

const reader = vi.hoisted(() => ({ account: null as { accountId: string } | null, asked: 0, answer: [{ n: 0 }] as unknown, live: true }));
vi.mock('../auth/session', () => ({ currentAccount: async () => reader.account }));
vi.mock('./live', () => ({ postsLive: () => reader.live }));
vi.mock('../db', () => ({
  sql: async () => {
    reader.asked++;
    if (reader.answer instanceof Error) throw reader.answer;
    return reader.answer;
  },
}));

const { myPage } = await import('./notices');

afterEach(() => {
  Object.assign(reader, { account: null, asked: 0, answer: [{ n: 0 }], live: true });
  vi.restoreAllMocks();
});

describe('the link to My page', () => {
  it('is not there for a visitor, and costs no query', async () => {
    expect(await myPage()).toBeNull();
    expect(reader.asked).toBe(0);
  });

  it('is there for a member, with a mark while there is something new', async () => {
    reader.account = { accountId: 'a' };
    expect(await myPage()).toEqual({ news: false });
    reader.answer = [{ n: 3 }];
    expect(await myPage()).toEqual({ news: true });
  });

  it('is not there while posts are off', async () => {
    Object.assign(reader, { account: { accountId: 'a' }, live: false });
    expect(await myPage()).toBeNull();
    expect(reader.asked).toBe(0);
  });

  it('never keeps a page from opening', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    Object.assign(reader, { account: { accountId: 'a' }, answer: new Error('no connection') });
    expect(await myPage()).toBeNull();
    expect(said).toHaveBeenCalledOnce();
  });
});
