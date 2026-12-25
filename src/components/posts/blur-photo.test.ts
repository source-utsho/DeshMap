import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PostItem, PostPhotoView } from '@/lib/posts/types';
import { blurPhoto, picturesNow } from './blur-photo';

const photo = (id: string, v: string) => ({ id, v, width: 800, height: 600 }) as PostPhotoView;
const post = (...photos: PostPhotoView[]) => ({ id: 'p1', photos }) as PostItem;
const SPOTS = [{ x: 0.1, y: 0.2, w: 0.3, h: 0.4 }];

afterEach(() => vi.unstubAllGlobals());
function answer(response: () => Promise<Response>, onLine = true) {
  vi.stubGlobal('navigator', { onLine });
  const fetch = vi.fn(response);
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

describe('a blur of a photo of one’s own', () => {
  it('sends the marks once; from then on this tab knows the new picture, wherever the old one is named', async () => {
    const fetch = answer(async () => Response.json({ id: 'a', v: 'two' }));
    const [before, other] = [post(photo('a', 'one'), photo('b', 'x')), post(photo('b', 'x'))];
    expect(picturesNow(before)).toBe(before);
    expect(await blurPhoto({ id: 'a', v: 'one' }, SPOTS, 'en')).toBeNull();
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/posts/photo/a/blur', expect.objectContaining({ method: 'POST', body: JSON.stringify({ spots: SPOTS }) }));
    expect(picturesNow(before).photos.map((p) => p.v)).toEqual(['two', 'x']);
    expect(before.photos[0]!.v).toBe('one');
    expect(picturesNow(other)).toBe(other);

    // Blurred once more: a copy of the page from before both goes to the last one, and what the server says since stands.
    answer(async () => Response.json({ id: 'a', v: 'three' }));
    await blurPhoto({ id: 'a', v: 'two' }, SPOTS, 'en');
    expect(picturesNow(before).photos[0]!.v).toBe('three');
    const newer = post(photo('a', 'from another phone'));
    expect(picturesNow(newer)).toBe(newer);
  });

  it('of one in the post sheet it says whose it is, and which picture it was nobody knows', async () => {
    const fetch = answer(async () => Response.json({ id: 'c', v: 'two' }));
    expect(await blurPhoto({ id: 'c', by: 'tag-of-alo' }, SPOTS, 'en')).toBeNull();
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/posts/photo/c/blur', expect.objectContaining({ headers: { 'content-type': 'application/json', 'x-deshmap-member': 'tag-of-alo' } }));
    const other = post(photo('c', 'undefined'));
    expect(picturesNow(other)).toBe(other);
  });

  it.each([
    [401, 'signed_out', 'signedOut'],
    [403, 'blocked', 'blocked'],
    [403, 'cross_site', 'failed'],
    [404, 'not_found', 'gone'],
    [409, 'another_member', 'another'],
    [500, 'internal', 'failed'],
    [503, 'busy', 'failed'],
  ])('%i %s', async (status, type, key) => {
    answer(async () => Response.json({ type }, { status }));
    expect(await blurPhoto({ id: 'b', v: 'x' }, SPOTS, 'en')).toEqual({ key });
    expect(picturesNow(post(photo('b', 'x'))).photos[0]!.v).toBe('x');
  });

  it('429 says when to try again, in the reader’s language', async () => {
    answer(async () => new Response('{}', { status: 429, headers: { 'retry-after': '130' } }));
    expect(await blurPhoto({ id: 'b', v: 'x' }, SPOTS, 'bn')).toEqual({ key: 'limit', time: '৩ মিনিট' });
  });

  it('a phone with no network asks nothing; a connection that breaks, also half-way through the answer, does not tell what became of it', async () => {
    const fetch = answer(async () => Response.json({}), false);
    expect(await blurPhoto({ id: 'b', v: 'x' }, SPOTS, 'en')).toEqual({ key: 'offline' });
    expect(fetch).not.toHaveBeenCalled();
    answer(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(await blurPhoto({ id: 'b', v: 'x' }, SPOTS, 'en')).toEqual({ key: 'network' });
    answer(async () => new Response('{"id":"b","v":'));
    expect(await blurPhoto({ id: 'b', v: 'x' }, SPOTS, 'en')).toEqual({ key: 'network' });
  });
});
