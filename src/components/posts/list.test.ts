// The plain half of a list of posts (docs/specs/network-3-posts, card 5a).

import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetReader } from '@/lib/posts/forget-reader';
import type { OwnList, PostItem } from '@/lib/posts/types';
import { askPart, beside, countsOf, deletedHere, deletePost, drawnWith, endOf, goOn, keepCounts, keepList, keepMade, keepOwn, keptList, keptOwn, madeHere, readAgain, withOlder, type End, type Shown } from './list';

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
  const from: End = { cursor: 'n1', last: 'b' };

  it('goes under it, each post once, with where it goes on', () => {
    expect(endOf(list('ab', 'n1'))).toEqual(from);
    expect(endOf(list('ab'))).toBeNull();
    expect(withOlder(list('ab', 'n1'), list('bcd', 'n2'), from)).toEqual(list('abcd', 'n2'));
    expect(withOlder(list('ab', 'n1'), list('cd', null, { ended: true }), from)).toEqual(list('abcd', null, { ended: true }));
  });

  it('fits under a list that was drawn again meanwhile, where no post can be missing between the two', () => {
    // "a" was deleted: the first part reaches one further, to "c".
    expect(withOlder(list('bc', 'n2'), list('cde', 'n5'), from)).toEqual(list('bcde', 'n5'));
    // "b" was deleted, from which the part goes on: "c" is in both.
    expect(withOlder(list('ac', 'n3'), list('cde', 'n5'), from)).toEqual(list('acde', 'n5'));
    // The last one was deleted by somebody else and nothing else changed: asked with the same cursor.
    expect(withOlder(list('a', 'n1'), list('cd', 'n4'), from)).toEqual(list('acd', 'n4'));
  });

  it('does not fit when a new post has pushed the last one out: "b" would be missing', () => {
    expect(withOlder(list('Na', 'n0'), list('cd', 'n4'), from)).toBeNull();
    expect(withOlder(list('Na', 'n0'), list('', null), from)).toBeNull();
  });
});

describe('the older posts under a page that was drawn again', () => {
  afterEach(() => vi.unstubAllGlobals());
  const page = { kind: 'firm', id: 'F-1' } as const;
  const serve = (parts: Record<string, Shown | number>) => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (address: string) => {
      const query = new URL(address, 'https://deshmap.invalid').searchParams;
      asked.push(`${query.get('kind')} ${query.get('id')} ${query.get('cursor')}`);
      const part = parts[query.get('cursor')!];
      return typeof part === 'number' ? new Response('{}', { status: part }) : Response.json(part);
    });
    return asked;
  };
  const { signal } = new AbortController();
  const ask = (cursor: string) => askPart(page, cursor, signal);

  it('are read again as far down as the reader had come, and no further', async () => {
    const asked = serve({ n1: list('cd', 'n2'), n2: list('ef', 'n3') });
    expect(await readAgain(ask, list('ab', 'n1'), 5, signal)).toEqual(list('abcdef', 'n3'));
    expect(asked).toEqual(['firm F-1 n1', 'firm F-1 n2']);
  });

  it('leave out what has gone since, and end where the list ends', async () => {
    serve({ n1: list('d', null, { ended: true }) });
    const again = await readAgain(ask, list('ab', 'n1'), 4, signal);
    expect(again).toEqual(list('abd', null, { ended: true }));
    expect(goOn(list('abcd', 'far'), again)).toEqual(again);
  });

  it('do not take away what "Older" brought meanwhile', async () => {
    serve({ n1: list('cd', 'n2') });
    expect(goOn(list('abcdef', 'far'), await readAgain(ask, list('ab', 'n1'), 4, signal))).toEqual(list('abcdef', 'far'));
  });

  it('stay as they are without an answer', async () => {
    serve({ n1: 500 });
    await expect(readAgain(ask, list('ab', 'n1'), 4, signal)).rejects.toThrow('500');
  });
});

it('remembers a list for Back: for this page, and for this kind of reader', () => {
  const page = { kind: 'work', id: 'C-1' } as const;
  expect(keptList(page, true)).toBeNull();
  keepList(page, true, list('abc', 'n1'));
  expect(keptList({ ...page }, true)).toEqual(list('abc', 'n1'));
  // Signed out since: "Delete" stood on some of those posts.
  expect(keptList(page, false)).toBeNull();
  expect(keptList({ kind: 'work', id: 'C-2' }, true)).toBeNull();
  const own = { posts: [{ id: 'a' }], next: null } as unknown as OwnList;
  expect(keptOwn()).toBeNull();
  keepOwn(own);
  expect(keptOwn()).toBe(own);
});

it('names the posts beside one', () => {
  const { posts } = list('abc');
  expect(beside(posts, 'b')).toEqual({ before: 'a', after: 'c' });
  expect(beside(posts, 'a')).toEqual({ before: null, after: 'b' });
  expect(beside(posts, 'c')).toEqual({ before: 'b', after: null });
  expect(beside(posts, 'x')).toEqual({ before: null, after: null });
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
    [403, { key: 'failed' }], // blocked, or not from a page of DeshMap's
    [500, { key: 'failed' }],
  ] as const)('%i', async (status, expected) => {
    answer(async () => new Response('{}', { status }));
    expect(await deletePost('p1', 'en')).toEqual(expected);
  });

  it('somebody else’s post, because they have signed in here since: it says so, and the post is still there', async () => {
    answer(async () => Response.json({ type: 'not_yours', title: 'Refused', status: 403 }, { status: 403 }));
    expect(await deletePost('p2', 'en')).toEqual({ key: 'notYours' });
    expect(deletedHere()).not.toContain('p2');
    answer(async () => new Response(null, { status: 204 }));
    await deletePost('p2', 'en');
    expect(deletedHere()).toContain('p2');
  });

  it('the pages that the phone has saved are gone through when the post is not there any more, and else left alone', async () => {
    const has = vi.fn(async () => false);
    vi.stubGlobal('caches', { has });
    for (const [status, looks] of [[403, 0], [500, 0], [204, 1], [404, 2]] as const) {
      answer(async () => new Response(status === 204 ? null : '{}', { status }));
      await deletePost('p3', 'en');
      expect(has, String(status)).toHaveBeenCalledTimes(looks);
    }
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

describe('a page that is older than what this tab knows', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lacks a post that was made here, until a drawing of it brings the post, or the post is deleted', async () => {
    keepMade('m1', { kind: 'work', id: 'C-1' });
    keepMade('m2', { kind: 'work', id: 'C-1' });
    drawnWith([post('x')]);
    expect([madeHere('m1'), madeHere('m2'), madeHere('x')]).toEqual([true, true, false]);
    drawnWith([post('m1'), post('x')]);
    expect([madeHere('m1'), madeHere('m2')]).toEqual([false, true]);
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('fetch', async () => new Response(null, { status: 204 }));
    await deletePost('m2', 'en');
    expect(madeHere('m2')).toBe(false);
  });
});

describe('the hearts and comments of a post, of which this tab holds more than one copy', () => {
  const copy = (id: string, likes: number, readAt: number, liked = false) => ({ id, liked, likes, comments: 0, readAt });

  it('are those the server gave last, whichever copy is drawn', () => {
    const old = copy('old', 5, 100);
    expect(countsOf(old)).toBe(old);
    keepCounts('old', copy('old', 6, 200, true)); // the reader's own like
    expect(countsOf(old)).toEqual({ liked: true, likes: 6, comments: 0, readAt: 200 });
    // An answer that was on its way since before the like, and a page that was drawn after it.
    keepCounts('old', copy('old', 5, 150));
    expect(countsOf(copy('old', 5, 150))).toMatchObject({ liked: true, likes: 6 });
    expect(countsOf(copy('old', 9, 300, true))).toMatchObject({ liked: true, likes: 9 });
    expect(countsOf(copy('other', 1, 50))).toMatchObject({ liked: false, likes: 1 });
  });

  it('say nothing of a heart that was the reader’s once they read as a visitor', () => {
    keepCounts('mine', copy('mine', 1, 200, true));
    expect(countsOf(copy('mine', 1, 300, false))).toMatchObject({ liked: false });
  });

  it('are forgotten when a member signs out, and with them the lists that say what was the member’s own', () => {
    const page = { kind: 'work', id: 'C-9' } as const;
    keepList(page, true, list('ab', 'far'));
    keepOwn({ posts: [], next: null });
    keepCounts('ours', copy('ours', 1, 200, true));
    forgetReader();
    expect(keptList(page, true)).toBeNull();
    expect(keptOwn()).toBeNull();
    const old = copy('ours', 0, 100);
    expect(countsOf(old)).toBe(old);
  });
});
