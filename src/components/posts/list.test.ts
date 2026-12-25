// The plain half of a list of posts (docs/specs/network-3-posts, card 5a).

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PostItem } from '@/lib/posts/types';
import { deletePost, goOn, withOlder, without, type Shown } from './list';

const post = (id: string, body = id) => ({ id, body }) as PostItem;
const list = (ids: string, next: string | null = null, rest: Partial<Shown> = {}): Shown => ({ posts: [...ids].map((id) => post(id)), next, ...rest });
const ids = (shown: Shown) => shown.posts.map((p) => p.id).join('');

describe('a list whose page is drawn again', () => {
  it('shows a new post first and keeps the older ones that were loaded', () => {
    const after = goOn(list('abcdef', 'far'), list('Nabc', 'near'));
    expect([ids(after), after.next]).toEqual(['Nabcdef', 'far']);
  });

  it('takes the newest as the server has them now', () => {
    const after = goOn(list('abcd', 'far'), { posts: [post('a', 'changed'), post('b')], next: 'near' });
    expect(after.posts.map((p) => p.body)).toEqual(['changed', 'b', 'c', 'd']);
  });

  it('closes the gap of a deleted post without losing what was loaded', () => {
    // "b" was deleted: the server's first part reaches one further, to "d", which was loaded already.
    expect(goOn(list('acdef', 'far'), list('acd', 'near'))).toEqual(list('acdef', 'far'));
  });

  it('starts again where nothing older was loaded, and where the two do not meet', () => {
    const first = list('Nab', 'near');
    expect(goOn(list('abc', 'far'), list('abc', 'near'))).toEqual(list('abc', 'near'));
    expect(goOn(list('xyz', 'far'), first)).toBe(first);
    expect(goOn(list('abc', 'far'), list(''))).toEqual(list(''));
  });

  it('believes the server when nothing older is left', () => {
    expect(goOn(list('abcd', 'far'), list('ab'))).toEqual(list('ab'));
  });

  it('keeps that it has ended', () => {
    expect(goOn(list('abcd', null, { ended: true }), list('Nab', 'near'))).toEqual(list('Nabcd', null, { ended: true }));
  });
});

describe('the next part of a list', () => {
  it('goes under it, each post once, with where it goes on', () => {
    expect(withOlder(list('ab', 'n1'), list('bcd', 'n2'))).toEqual(list('abcd', 'n2'));
    expect(withOlder(list('ab', 'n1'), list('cd', null, { ended: true }))).toEqual(list('abcd', null, { ended: true }));
  });
});

describe('a post taken out of a list', () => {
  it('names its neighbours', () => {
    const { shown, before, after } = without(list('abc', 'n'), 'b');
    expect([ids(shown), shown.next, before?.id, after?.id]).toEqual(['ac', 'n', 'a', 'c']);
    expect(without(list('abc'), 'a')).toMatchObject({ before: null, after: { id: 'b' } });
    expect(without(list('abc'), 'c')).toMatchObject({ before: { id: 'b' }, after: null });
  });
});

describe('the answer to “Delete”', () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (response: () => Promise<Response>, onLine = true) => {
    vi.stubGlobal('navigator', { onLine });
    const fetch = vi.fn(response);
    vi.stubGlobal('fetch', fetch);
    return fetch;
  };

  it('asks once, for this post', async () => {
    const fetch = answer(async () => new Response(null, { status: 204 }));
    expect(await deletePost('p1', 'en')).toBe('deleted');
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/posts/p1', expect.objectContaining({ method: 'DELETE' }));
  });

  it.each([
    [404, 'gone'],
    [401, { key: 'signedOut' }],
    [403, { key: 'failed' }],
    [500, { key: 'failed' }],
  ] as const)('%i', async (status, expected) => {
    answer(async () => new Response('{}', { status }));
    expect(await deletePost('p1', 'en')).toEqual(expected);
  });

  it('429 says when to try again, in the reader’s language', async () => {
    answer(async () => new Response('{}', { status: 429, headers: { 'retry-after': '130' } }));
    expect(await deletePost('p1', 'en')).toEqual({ key: 'limit', time: '3 minutes' });
    expect(await deletePost('p1', 'bn')).toEqual({ key: 'limit', time: '৩ মিনিট' });
  });

  it('a phone with no network asks nothing; a connection that breaks does not tell what became of it', async () => {
    const fetch = answer(async () => new Response(null, { status: 204 }), false);
    expect(await deletePost('p1', 'en')).toEqual({ key: 'offline' });
    expect(fetch).not.toHaveBeenCalled();
    answer(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(await deletePost('p1', 'en')).toEqual({ key: 'network' });
  });
});
