// What the answers to a like and a comment become (docs/specs/network-3-posts, C7, C8, C31, C32), and
// the list of comments when its page is drawn again.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { translator } from '@/lib/i18n/messages';
import { IDENTITY_ID } from '@/lib/identity/token';
import type { CommentList, CommentView } from '@/lib/posts/types';
import { actLine, askComments, dropComment, goOnReading, newKey, sendComment, sendLike, type ActProblem } from './acts';

const fetched = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
beforeEach(() => {
  fetched.mockReset();
  vi.stubGlobal('fetch', fetched);
  vi.stubGlobal('navigator', { onLine: true });
});
afterEach(() => vi.unstubAllGlobals());
const answer = (status: number, body: unknown, headers?: HeadersInit) => fetched.mockResolvedValueOnce(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers }));

describe('a request', () => {
  it('goes to its address with what it needs, and gives the answer back', async () => {
    answer(200, { liked: true, likes: 3, readAt: 5 });
    expect(await sendLike('p1', true, 'en')).toEqual({ liked: true, likes: 3, readAt: 5 });
    answer(201, { comment: { id: 'c' }, state: 'public', comments: 1, readAt: 5 });
    expect(await sendComment('p1', { key: 'k', body: 'কথা' }, 'tag-of-alo', 'en')).toMatchObject({ comments: 1 });
    answer(200, { comments: 0, readAt: 5 });
    expect(await dropComment('c1', 'en')).toEqual({ comments: 0, readAt: 5 });
    answer(200, { comments: [], next: null });
    expect(await askComments('p1', 'a/b+c', 'en')).toEqual({ comments: [], next: null });
    expect(fetched.mock.calls.map(([url, init]) => [init.method, url, init.body])).toEqual([
      ['POST', '/api/posts/p1/like', '{"on":true}'],
      ['POST', '/api/posts/p1/comments', '{"key":"k","body":"কথা"}'],
      ['DELETE', '/api/comments/c1', undefined],
      ['GET', '/api/posts/p1/comments?cursor=a%2Fb%2Bc', undefined],
    ]);
    // Of these a comment alone has words, and says whose they are.
    expect(fetched.mock.calls.map(([, init]) => new Headers(init.headers).get('x-deshmap-member'))).toEqual([null, 'tag-of-alo', null, null]);
  });

  it('that did not go through says why', async () => {
    const cases: [number, unknown, ActProblem, HeadersInit?][] = [
      [401, { type: 'signed_out' }, { key: 'signedOut' }],
      [403, { type: 'blocked' }, { key: 'blocked' }],
      [403, { type: 'not_yours' }, { key: 'notYours' }],
      [403, { type: 'forbidden' }, { key: 'failed' }],
      [404, { type: 'no_such_post' }, { key: 'gone' }],
      [409, { type: 'another_member' }, { key: 'another' }],
      [409, { type: 'conflict' }, { key: 'failed' }],
      [422, { type: 'comment_too_long' }, { key: 'failed' }],
      [429, { type: 'comments_per_day' }, { key: 'day', time: '3 hours' }, { 'retry-after': '7300' }],
      [429, { type: 'rate_limited' }, { key: 'limit', time: '2 minutes' }, { 'retry-after': '61' }],
      [429, 'busy', { key: 'limit', time: '1 minute' }],
      [500, '<h1>', { key: 'failed' }],
      // Not ours: a hotel's sign-in page, or somebody else's JSON.
      [200, '<h1>Welcome</h1>', { key: 'network' }],
      [200, { ok: true }, { key: 'network' }],
    ];
    for (const [status, body, problem, headers] of cases) {
      answer(status, body, headers);
      expect(await sendLike('p1', true, 'en'), `${status} ${JSON.stringify(body)}`).toEqual(problem);
    }
    fetched.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await sendLike('p1', true, 'en')).toEqual({ key: 'network' });
    fetched.mockClear();
    vi.stubGlobal('navigator', { onLine: false });
    expect(await sendLike('p1', true, 'en')).toEqual({ key: 'offline' });
    expect(fetched).not.toHaveBeenCalled();
  });

  it('has a line in both languages for each of them, with the time in it', () => {
    const problems: ActProblem[] = [...(['signedOut', 'another', 'blocked', 'notYours', 'gone', 'offline', 'network', 'failed'] as const).map((key) => ({ key })), { key: 'limit', time: 'T1' }, { key: 'day', time: 'T2' }];
    for (const lang of ['bn', 'en'] as const) {
      const lines = problems.map((p) => actLine(p, translator(lang)));
      expect(new Set(lines).size).toBe(problems.length);
      for (const line of lines) expect(line).not.toMatch(/^posts\.|\{/);
      expect(lines.at(-2)).toContain('T1');
      expect(lines.at(-1)).toContain('T2');
    }
  });

  it('has a key of its own, as the addresses take it', () => {
    const keys = Array.from({ length: 50 }, newKey);
    expect(new Set(keys).size).toBe(50);
    for (const key of keys) expect(key).toMatch(IDENTITY_ID);
  });
});

describe('comments whose page is drawn again', () => {
  const list = (ids: string, next: string | null = null): CommentList => ({ comments: [...ids].map((id) => ({ id }) as CommentView), next });

  it('keep the later ones that were loaded, after the first part as it is now', () => {
    expect(goOnReading(list('abcdef', 'far'), list('abc', 'near'))).toEqual(list('abcdef', 'far'));
    // "b" was deleted: the first part reaches one further, to "d".
    expect(goOnReading(list('abcdef', 'far'), list('acd', 'near'))).toEqual(list('acdef', 'far'));
  });

  it('are the server’s where nothing later was loaded, and where it has them all', () => {
    expect(goOnReading(list('abc', 'far'), list('acd', 'near'))).toEqual(list('acd', 'near'));
    expect(goOnReading(list('abcd'), list('abcdN'))).toEqual(list('abcdN'));
    expect(goOnReading(list('abcd'), list('ab'))).toEqual(list('ab'));
  });
});
