import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepIntent } from '@/lib/posts/intent';
import type { PostPage } from '@/lib/posts/types';
import { PostDraft, type TakenPhoto } from './post-draft';

// The photos of a post (docs/specs/network-3-posts, C3, C10, C11): kept on the phone until "Post", then
// sent one by one, once each, and the post after them. The words are post-draft.test.ts, the screen
// e2e/net3-photo.spec.ts.

const PAGE: PostPage = { kind: 'work', id: 'T-1048576', name: 'কাপাসিয়ার সেতু' };
const PLACE: PostPage = { kind: 'place', id: 'U-166', name: 'কাপাসিয়া উপজেলা' };
const NOW = Date.UTC(2026, 11, 25, 8, 20, 30);

type Answer = { status: number; body?: object | null; retryAfter?: number } | 'cut' | 'silent';
/** What left the phone, in order: photos with their picture, posts with their body. */
let sent: ({ photo: string; type: string } | { post: Record<string, unknown> })[];
/** Whose each was, by the header that says so. */
let whose: (string | null)[];
let photoAnswers: Answer[];
let postAnswers: Answer[];
let ids: number;
let requests: FakeRequest[];

const next = (answers: Answer[]) => (answers.length > 1 ? answers.shift()! : answers[0]!);
const took = (): Answer => ({ status: 201, body: { photoId: `photo-${++ids}`, width: 800, height: 600 } });
const says = (status: number, type: string, more: object = {}): Answer => ({ status, body: { type, title: type, status, ...more } });

/** As much of an XMLHttpRequest as an upload needs. A test moves `upload.onprogress` itself. */
class FakeRequest {
  upload: { onprogress?: (event: { lengthComputable: boolean; loaded: number; total: number }) => void } = {};
  onload?: () => void;
  onerror?: () => void;
  onabort?: () => void;
  status = 0;
  response: unknown = null;
  #to = '';
  #headers = new Headers();
  #retryAfter: number | undefined;
  constructor() {
    requests.push(this);
  }
  open(method: string, url: string) {
    this.#to = `${method} ${url}`;
  }
  setRequestHeader(name: string, value: string) {
    this.#headers.set(name, value);
  }
  getResponseHeader = (name: string) => (name === 'retry-after' ? (this.#retryAfter?.toString() ?? null) : null);
  async send(picture: Blob) {
    expect(this.#to).toBe('POST /api/posts/photo');
    whose.push(this.#headers.get('x-deshmap-member'));
    sent.push({ photo: await picture.text(), type: this.#headers.get('content-type')! });
    const answer = next(photoAnswers);
    if (answer === 'silent') return;
    if (answer === 'cut') return this.onerror!();
    const { status, body = null, retryAfter } = body201(answer);
    Object.assign(this, { status, response: body });
    this.#retryAfter = retryAfter;
    this.onload!();
  }
  abort() {
    this.onabort!();
  }
}
/** `took` for each photo anew: the answers' last one is given again and again. */
const body201 = (answer: Exclude<Answer, string>) => (answer.status === 201 ? (took() as Exclude<Answer, string>) : answer);

const photo = (name: string, change: Partial<TakenPhoto> = {}): TakenPhoto => ({
  picture: new Blob([name], { type: 'image/jpeg' }),
  position: { lat: 24.1, lng: 90.5, accuracy: 12, at: NOW - 1000 },
  takenAt: NOW,
  ...change,
});
function draft(words: string, ...photos: (string | TakenPhoto)[]): PostDraft {
  const one = new PostDraft();
  one.drawnFor('Alo'); // the page says so, before any name is there
  one.open();
  one.write(words);
  for (const each of photos) one.add(typeof each === 'string' ? photo(each) : each);
  return one;
}
const names = () => sent.map((each) => ('photo' in each ? each.photo : 'post'));
const posts = () => sent.flatMap((each) => ('post' in each ? [each.post] : []));
const idOf = (one: PostDraft, n: number) => one.get().photos[n]!.id;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  sent = [];
  whose = [];
  requests = [];
  ids = 0;
  photoAnswers = [took()];
  ids = 0;
  postAnswers = [{ status: 201, body: { id: 'AbCdEfGhIjKlMnOpQrStUv', path: '/p/AbCdEfGhIjKlMnOpQrStUv', state: 'public' } }];
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('XMLHttpRequest', FakeRequest);
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
    whose.push(new Headers(init.headers).get('x-deshmap-member'));
    sent.push({ post: JSON.parse(init.body as string) as Record<string, unknown> });
    const answer = next(postAnswers);
    if (answer === 'cut' || answer === 'silent') throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify(answer.body ?? null), { status: answer.status });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('photos in the draft', () => {
  it('nothing leaves the phone before “Post”', () => {
    const one = draft('', 'a', 'b');
    one.mark(idOf(one, 0), 'before');
    one.blur(idOf(one, 1), new Blob(['blurred']));
    one.remove(idOf(one, 0));
    one.close();
    one.open();
    expect(one.get().photos).toHaveLength(1);
    expect(sent).toEqual([]);
  });

  it('four, and no fifth', () => {
    const one = draft('', 'a', 'b', 'c');
    expect(one.add(photo('d'))).toBe(true);
    expect(one.add(photo('e'))).toBe(false);
    expect(one.get().photos).toHaveLength(4);
    one.remove(idOf(one, 1));
    expect(one.add(photo('f'))).toBe(true);
    expect(new Set(one.get().photos.map((each) => each.id)).size).toBe(4);
  });

  it('marked before, during or after, and not marked any more', () => {
    const one = draft('', 'a', 'b');
    one.mark(idOf(one, 1), 'after');
    expect(one.get().photos.map((each) => each.tag)).toEqual([null, 'after']);
    one.mark(idOf(one, 1), null);
    expect(one.get().photos.map((each) => each.tag)).toEqual([null, null]);
  });
});

describe('sending photos', () => {
  it('one by one, then the post, each with the position and the time of its own moment', async () => {
    const [first, second] = [photo('a'), photo('b', { position: { lat: 24.2, lng: 90.6, accuracy: 800, at: NOW + 60_000 }, takenAt: NOW + 61_000 })];
    const one = draft('দুটি ছবি', first, second);
    one.mark(idOf(one, 1), 'during');
    await one.send(PAGE);
    expect(sent).toEqual([
      { photo: 'a', type: 'image/jpeg' },
      { photo: 'b', type: 'image/jpeg' },
      {
        post: {
          key: expect.any(String),
          page: { kind: 'work', id: 'T-1048576' },
          body: 'দুটি ছবি',
          photos: [
            { photoId: 'photo-1', position: first.position, takenAt: first.takenAt },
            { photoId: 'photo-2', position: second.position, takenAt: second.takenAt, tag: 'during' },
          ],
        },
      },
    ]);
    expect(one.get()).toEqual({ words: '', photos: [], upload: null, sending: false, problem: null, sent: { id: 'AbCdEfGhIjKlMnOpQrStUv', state: 'public' }, known: true });
  });

  it('photos alone are a post; words that are too long are none', async () => {
    const one = draft(' \n', 'a');
    await one.send(PAGE);
    expect(posts()).toMatchObject([{ body: '' }]);
    const long = draft('ক্ষ'.repeat(501), 'a');
    sent = [];
    await long.send(PAGE);
    expect(sent).toEqual([]);
  });

  it('says which photo is on its way, and how much of it', async () => {
    photoAnswers = ['silent'];
    const one = draft('', 'a', 'b');
    void one.send(PAGE);
    await vi.advanceTimersByTimeAsync(0);
    expect(one.get()).toMatchObject({ sending: true, upload: { nth: 1, of: 2, pct: 0 } });
    requests.at(-1)!.upload.onprogress!({ lengthComputable: true, loaded: 455, total: 1000 });
    expect(one.get().upload).toEqual({ nth: 1, of: 2, pct: 45 });
    requests.at(-1)!.upload.onprogress!({ lengthComputable: true, loaded: 1000, total: 1000 }); // the server still has to answer
    expect(one.get().upload).toEqual({ nth: 1, of: 2, pct: 99 });
  });

  it('a slow network has all the time it needs; only one that stands still has failed', async () => {
    photoAnswers = ['silent'];
    const one = draft('', 'a');
    const became = one.send(PAGE);
    for (let i = 1; i <= 20; i++) {
      await vi.advanceTimersByTimeAsync(29_000);
      requests.at(-1)!.upload.onprogress!({ lengthComputable: true, loaded: i, total: 100 });
    }
    expect(one.get().sending).toBe(true);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await became).toEqual({ key: 'network' });
    expect(one.get()).toMatchObject({ sending: false, upload: null, problem: { key: 'network' } });
  });

  it('nothing changes while the post is on its way', async () => {
    photoAnswers = ['silent'];
    const one = draft('', 'a', 'b');
    void one.send(PAGE);
    await vi.advanceTimersByTimeAsync(0);
    const before = one.get().photos;
    one.remove(before[0]!.id);
    one.mark(before[0]!.id, 'after');
    one.blur(before[0]!.id, new Blob(['x']));
    expect(one.add(photo('c'))).toBe(false);
    expect(one.get().photos).toEqual(before);
  });
});

describe('“Try again” sends no photo a second time', () => {
  it('the network lost at the second photo', async () => {
    photoAnswers = [took(), 'cut', took()];
    ids = 0;
    const one = draft('এক', 'a', 'b', 'c');
    await one.send(PAGE);
    expect(names()).toEqual(['a', 'b']);
    expect(one.get()).toMatchObject({ words: 'এক', sending: false, upload: null, problem: { key: 'network' } });
    await one.send(PAGE);
    expect(names()).toEqual(['a', 'b', 'b', 'c', 'post']);
    expect(posts()[0]).toMatchObject({ photos: [{ photoId: 'photo-1' }, { photoId: 'photo-2' }, { photoId: 'photo-3' }] });
  });

  it('the answer to the post was lost: the same post under the same key', async () => {
    postAnswers = ['cut', { status: 200, body: { id: 'x', state: 'public' } }];
    const one = draft('এক', 'a');
    await one.send(PAGE);
    await one.send(PAGE);
    expect(names()).toEqual(['a', 'post', 'post']);
    expect(posts()[0]).toEqual(posts()[1]);
    expect(one.get().sent).toEqual({ id: 'x', state: 'public' });
  });

  it.each<[string, (one: PostDraft) => void, string[]]>([
    ['one more', (one) => void one.add(photo('b')), ['b']],
    ['one less', (one) => one.remove(idOf(one, 0)), []],
    ['a mark', (one) => one.mark(idOf(one, 0), 'after'), []],
  ])('changed after a lost answer (%s), it goes under the same key: what the first try had made is not left beside a second post, unsaid', async (_, change, more) => {
    postAnswers = ['cut', { status: 200, body: { id: 'first', state: 'public' } }, { status: 201, body: { id: 'second', state: 'public' } }];
    const one = draft('এক', 'a');
    await one.send(PAGE);
    change(one);
    expect(one.get().problem).toBeNull();
    const here = one.get().photos.length;
    expect(await one.send(PAGE)).toEqual({ key: 'already', post: 'first' });
    expect(names()).toEqual(['a', 'post', ...more, 'post']);
    expect(posts()[1]!.key).toBe(posts()[0]!.key);
    expect(one.get()).toMatchObject({ words: 'এক', sent: null, problem: { key: 'already' } });
    expect(one.get().photos).toHaveLength(here);
    // “Post” once more: a second post, which cannot have the photos of the first. They are sent anew.
    const key = posts()[0]!.key;
    sent = [];
    await one.send(PAGE);
    expect(names()).toEqual([...['a', 'b'].slice(0, here), 'post']);
    expect(posts()[0]!.key).not.toBe(key);
    expect(one.get().sent).toEqual({ id: 'second', state: 'public' });
  });

  it('or none of the tries had arrived: the last one is the post, with all that is here now', async () => {
    postAnswers = ['cut', 'cut', { status: 201, body: { id: 'x', state: 'public' } }];
    const one = draft('এক', 'a');
    await one.send(PAGE);
    one.add(photo('b'));
    await one.send(PAGE);
    one.mark(idOf(one, 0), 'after');
    await one.send(PAGE);
    expect(names()).toEqual(['a', 'post', 'b', 'post', 'post']);
    expect(new Set(posts().map((each) => each.key)).size).toBe(1);
    expect(one.get()).toMatchObject({ words: '', photos: [], sent: { id: 'x' } });
  });

  it('the server has forgotten them (after a day): then they are sent again', async () => {
    postAnswers = [says(409, 'photos_not_found'), { status: 201, body: { id: 'x', state: 'public' } }];
    const one = draft('', 'a', 'b');
    await one.send(PAGE);
    expect(one.get()).toMatchObject({ problem: { key: 'failed' }, photos: [{ photoId: null }, { photoId: null }] });
    await one.send(PAGE);
    expect(names()).toEqual(['a', 'b', 'post', 'a', 'b', 'post']);
    expect(one.get().sent).not.toBeNull();
  });
});

// A post is public at once, so after a lost answer its picture may be on everybody's screen.
describe('blurred after a try had sent it', () => {
  const blurred = new Blob(['blurred'], { type: 'image/jpeg' });
  /** Where the marks go, and what comes back. */
  const there = (answer: Awaited<ReturnType<PostDraft['blurSent']>> = null) => vi.fn<(id: string, by: string | undefined) => Promise<typeof answer>>(async () => answer);
  const pictures = (one: PostDraft) => Promise.all(one.get().photos.map((each) => each.picture.text()));

  it('it is blurred at the server first, and then here: the photo keeps its id and the post its key, so no clear picture and no second post are left', async () => {
    postAnswers = ['cut', { status: 200, body: { id: 'x', state: 'public' } }];
    const one = draft('', 'clear', 'b');
    one.readBy('Alo', PAGE);
    await one.send(PAGE);
    const blur = there();
    expect(await one.blurSent(idOf(one, 0), blurred, blur)).toBeNull();
    expect(blur).toHaveBeenCalledExactlyOnceWith('photo-1', 'Alo');
    expect(await pictures(one)).toEqual(['blurred', 'b']);
    expect(one.get().problem, 'of the try before').toBeNull();
    await one.send(PAGE);
    expect(names()).toEqual(['clear', 'b', 'post', 'post']);
    expect(posts()[1]).toEqual(posts()[0]);
    expect(one.get()).toMatchObject({ photos: [], sent: { id: 'x' } });
  });

  it.each(['offline', 'network', 'failed', 'signedOut', 'blocked'] as const)('no word that it is done (%s): the picture here stays as it is, and the reason is told', async (key) => {
    postAnswers = ['cut'];
    const one = draft('', 'clear');
    await one.send(PAGE);
    expect(await one.blurSent(idOf(one, 0), blurred, there({ key }))).toEqual({ key });
    expect(await pictures(one)).toEqual(['clear']);
    expect(one.get().photos[0]!.photoId).toBe('photo-1');
  });

  it('not there any more, after a day or with its post: the blurred one is sent anew, never the clear one', async () => {
    postAnswers = ['cut', { status: 201, body: { id: 'x', state: 'public' } }];
    const one = draft('', 'clear');
    await one.send(PAGE);
    expect(await one.blurSent(idOf(one, 0), blurred, there({ key: 'gone' }))).toBeNull();
    await one.send(PAGE);
    expect(names()).toEqual(['clear', 'post', 'blurred', 'post']);
    expect(posts()[1]).toMatchObject({ key: posts()[0]!.key, photos: [{ photoId: 'photo-2' }] });
  });

  it('it is in the post of an earlier try, and another post is being made: both have it blurred', async () => {
    postAnswers = ['cut', { status: 200, body: { id: 'first', state: 'public' } }, { status: 201, body: { id: 'second', state: 'public' } }];
    const one = draft('এক', 'clear');
    await one.send(PAGE);
    one.write('এক, দুই');
    await one.send(PAGE);
    const blur = there();
    await one.blurSent(idOf(one, 0), blurred, blur);
    expect(blur).toHaveBeenCalledWith('photo-1', 'Alo');
    await one.send(PAGE);
    expect(names()).toEqual(['clear', 'post', 'post', 'blurred', 'post']);
    expect(posts()[2]).toMatchObject({ photos: [{ photoId: 'photo-2' }] });
  });

  it('another member is signed in: it is not blurred under their name, and it goes from here', async () => {
    postAnswers = ['cut'];
    const one = draft('এক', 'clear');
    one.readBy('Alo', PAGE);
    await one.send(PAGE);
    expect(await one.blurSent(idOf(one, 0), blurred, there({ key: 'another' }))).toEqual({ key: 'another' });
    expect(one.get()).toMatchObject({ words: 'এক', photos: [], photosGone: 'another', problem: { key: 'another' } });
  });

  it('an upload that got no answer may have arrived, in no post: said of that photo alone, and the blurred one is sent', async () => {
    photoAnswers = [took(), 'cut', took()];
    ids = 0;
    const one = draft('', 'a', 'clear', 'c');
    await one.send(PAGE);
    expect(one.get().photos.map(({ photoId, unheard }) => [photoId, unheard ?? false])).toEqual([['photo-1', false], [null, true], [null, false]]);
    one.blur(idOf(one, 1), blurred);
    await one.send(PAGE);
    expect(names()).toEqual(['a', 'clear', 'blurred', 'c', 'post']);
    // A refusal is an answer: nothing was kept there.
    photoAnswers = [says(429, 'rate_limited')];
    const other = draft('', 'a');
    await other.send(PAGE);
    expect(other.get().photos[0]!.unheard ?? false).toBe(false);
  });
});

describe('what the server says to a photo', () => {
  it.each<[string, Answer, object]>([
    ['30 in an hour', { status: 429, body: { type: 'rate_limited', retryAfter: 600 } }, { key: 'photos', from: NOW + 630_000 }],
    ['the same, by the header alone', { status: 429, retryAfter: 600 }, { key: 'photos', from: NOW + 630_000 }],
    ['eight that are in no post', says(429, 'too_many_unsent'), { key: 'unsent' }],
    ['signed out', says(401, 'signed_out'), { key: 'signedOut' }],
    ['blocked', says(403, 'blocked'), { key: 'blocked' }],
    ['the server is busy', says(503, 'busy'), { key: 'failed' }],
    ['a page of the network’s own came instead', { status: 200, body: null }, { key: 'network' }],
    ['the connection broke', 'cut', { key: 'network' }],
  ])('%s: the post waits, and everything is kept', async (_, answer, problem) => {
    photoAnswers = [answer];
    const one = draft('এক', 'a', 'b');
    expect(await one.send(PAGE)).toEqual(problem);
    expect(names()).toEqual(['a']);
    expect(one.get()).toMatchObject({ words: 'এক', problem, sending: false, upload: null, photos: [{ photoId: null }, { photoId: null }] });
  });

  it.each([413, 415, 422])('no picture for it (%i): that photo is named', async (status) => {
    photoAnswers = [took(), says(status, 'too_small')];
    const one = draft('', 'a', 'b');
    await one.send(PAGE);
    expect(one.get().problem).toEqual({ key: 'refused', photo: idOf(one, 1), reason: 'unusable' });
  });

  it('nothing is sent without a connection', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const one = draft('', 'a');
    await one.send(PAGE);
    expect(one.get().problem).toEqual({ key: 'offline' });
    expect(sent).toEqual([]);
  });
});

describe('what the server says to a position', () => {
  it.each([
    ['no_position', 'position'],
    ['invalid', 'position'],
    ['outside', 'outside'],
    ['too_coarse', 'rough'],
    ['stale', 'stale'],
    ['clock', 'clock'],
    ['old', 'old'],
  ])('%s: the photo is named with its reason, and the rest is kept', async (type, reason) => {
    postAnswers = [says(422, type, { photoId: 'photo-2' }), { status: 201, body: { id: 'x', state: 'public' } }];
    const one = draft('এক', 'a', 'b', 'c');
    await one.send(PAGE);
    const refused = idOf(one, 1);
    expect(one.get()).toMatchObject({ words: 'এক', problem: { key: 'refused', photo: refused, reason } });
    // It stays said while that photo is in the post, whatever else changes.
    one.mark(idOf(one, 0), 'after');
    one.write('এক দুই');
    one.remove(idOf(one, 2));
    expect(one.get().problem).toMatchObject({ key: 'refused' });
    one.remove(refused);
    expect(one.get().problem).toBeNull();
    await one.send(PAGE);
    expect(names()).toEqual(['a', 'b', 'c', 'post', 'post']);
    expect(posts()[1]).toMatchObject({ body: 'এক দুই', photos: [{ photoId: 'photo-1', tag: 'after' }] });
  });

  it('a limit for photos is over when none is left: the words can go', async () => {
    photoAnswers = [says(429, 'too_many_unsent')];
    const one = draft('এক', 'a', 'b');
    await one.send(PAGE);
    one.remove(idOf(one, 0));
    expect(one.get().problem).toEqual({ key: 'unsent' });
    one.remove(idOf(one, 0));
    expect(one.get().problem).toBeNull();
  });
});

// Without photos: post-draft.test.ts. In the tab wait the words alone, whatever else the post has.
describe('the page is left while photos are on their way, or before anybody knows that the post is there', () => {
  let store: { kept: Map<string, string> } & Record<string, unknown>;
  beforeEach(() => {
    const kept = new Map<string, string>();
    store = { kept, getItem: (name: string) => kept.get(name) ?? null, setItem: (name: string, value: string) => void kept.set(name, value), removeItem: (name: string) => void kept.delete(name) };
    vi.stubGlobal('window', { sessionStorage: store });
  });
  const waits = () => [...store.kept.values()].join();
  const by = (name: string, words: string, ...photos: string[]) => {
    const one = draft('', ...photos);
    one.readBy(name, PAGE);
    if (words) one.write(words);
    return one;
  };

  it('the words wait from the first upload on, and with a key only once the post itself goes; a photo, its id and its place never do', async () => {
    photoAnswers = ['silent'];
    const one = by('Alo', 'এক', 'a', 'b');
    void one.send(PAGE);
    await vi.advanceTimersByTimeAsync(0);
    expect(names()).toEqual(['a']);
    const page = { kind: 'work', id: 'T-1048576', name: 'কাপাসিয়ার সেতু' };
    expect(JSON.parse(waits())).toEqual({ page, words: 'এক', by: 'Alo', photos: true, at: NOW });
    // The first photo never got an answer. This time both do, and the post's own is lost.
    await vi.advanceTimersByTimeAsync(30_000);
    photoAnswers = [took()];
    postAnswers = ['cut'];
    await one.send(PAGE);
    expect(JSON.parse(waits())).toEqual({ page, words: 'এক', by: 'Alo', photos: true, tried: { post: JSON.stringify({ page: { kind: 'work', id: 'T-1048576' }, body: 'এক' }), key: posts()[0]!.key }, at: expect.any(Number) });
    for (const never of ['photo-', '24.1', '90.5', String(NOW)]) expect(waits().replace(/"at":\d+/, ''), never).not.toContain(never);
    // The page is left while a third try sends one more photo: the key is there from before.
    photoAnswers = ['silent'];
    one.add(photo('c'));
    void one.send(PAGE);
    await vi.advanceTimersByTimeAsync(0);
    expect(JSON.parse(waits())).toMatchObject({ tried: { key: posts()[0]!.key } });
  });

  it('back on the page: the words are here, the photos are not, and it says so until there are new ones or the sheet closes', async () => {
    postAnswers = ['cut'];
    await by('Alo', 'এক', 'a').send(PAGE);
    const left = waits();
    const back = () => {
      store.kept.set('deshmap.words', left);
      return by('Alo', '');
    };
    const one = back();
    expect(one.get()).toMatchObject({ words: 'এক', photos: [], photosGone: 'left' });
    one.write('এক, দুই');
    expect(one.get().photosGone).toBe('left');
    one.close();
    one.open();
    expect(one.get().photosGone).toBeUndefined();
    const other = back();
    other.add(photo('b'));
    expect(other.get().photosGone).toBeUndefined();
    // Words that had none lose none.
    await by('Alo', 'এক').send(PAGE);
    expect(by('Alo', '').get()).toEqual({ words: 'এক', photos: [], upload: null, sending: false, problem: null, sent: null, known: true });
  });

  it('they are not a second post when the first one is there; with new photos it says that the first one stands', async () => {
    postAnswers = ['cut'];
    await by('Alo', 'এক', 'a').send(PAGE);
    const left = waits();
    const [first] = posts();
    postAnswers = [{ status: 200, body: { id: 'x', state: 'public' } }];
    for (const [photos, became] of [[[], { id: 'x', state: 'public' }], [['c'], { key: 'already', post: 'x' }]] as const) {
      sent = [];
      store.kept.set('deshmap.words', left);
      const one = by('Alo', '', ...photos);
      expect(one.get().words).toBe('এক');
      expect(await one.send(PAGE)).toEqual(became);
      expect(posts()[0]!.key).toBe(first!.key);
    }
  });

  it('once the post is there nothing waits, and a photo without words leaves nothing at all', async () => {
    await by('Alo', 'এক', 'a').send(PAGE);
    expect(waits()).toBe('');
    postAnswers = ['cut', { status: 201, body: { id: 'x', state: 'public' } }];
    const one = by('Alo', '', 'a');
    await one.send(PAGE);
    expect(waits()).toBe('');
    await one.send(PAGE);
    const [, lost, again] = posts();
    expect(again).toEqual(lost); // the same key, in the sheet that stayed open
  });

  it('signing in again on Facebook: the words wait without the photos', () => {
    const leaving = new Set<() => void>();
    vi.stubGlobal('window', {
      sessionStorage: store,
      location: { pathname: '/w/T-1048576', search: '' },
      addEventListener: (_: 'pagehide', act: () => void) => leaving.add(act),
      removeEventListener: (_: 'pagehide', act: () => void) => leaving.delete(act),
    });
    keepIntent('post', '/w/T-1048576');
    const one = by('Alo', 'এক', 'a');
    one.leaveToSignIn(PAGE);
    for (const act of leaving) act();
    const words = store.kept.get('deshmap.words');
    expect(JSON.parse(words!)).toEqual({ page: PAGE, words: 'এক', photos: true, at: NOW });
  });
});

describe('whose photos they are, and for which page', () => {
  it('stay when another page is chosen, and a sheet that asks for the page knows it; what is said of a work goes where there is none', () => {
    const one = draft('', 'a', 'b');
    one.turnTo(PAGE);
    one.mark(idOf(one, 0), 'before');
    one.close();
    expect(one.pageOfWords()).toEqual(PAGE);
    one.turnTo(null); // another one is being chosen
    expect(one.get().photos.map((each) => each.tag)).toEqual(['before', null]);
    one.turnTo({ ...PAGE, id: 'T-2097152' });
    expect(one.get().photos.map((each) => each.tag)).toEqual(['before', null]);
    one.turnTo(PLACE);
    expect(one.get().photos.map((each) => each.tag)).toEqual([null, null]);
    expect(draft('', 'first').pageOfWords()).toBeNull(); // taken before any page was chosen
  });

  it('go with the member who took them: under another one’s name only the words are left, and it says so', async () => {
    const one = new PostDraft();
    one.drawnFor('Alo');
    one.add(photo('first'));
    one.open();
    one.readBy('Alo', PAGE);
    one.write('এক');
    one.add(photo('second'));
    one.readBy('Alo', PAGE); // back from another tab, or signed in again
    expect(one.get().photos).toHaveLength(2);
    expect(one.get().photosGone).toBeUndefined();
    one.readBy('Badal', PAGE);
    expect(one.get()).toMatchObject({ words: 'এক', photos: [], photosGone: 'another' });
    await one.send(PAGE);
    expect(names()).toEqual(['post']);
    // The next ones are Badal's.
    one.write('দুই');
    one.add(photo('third'));
    one.readBy('Badal', PAGE);
    expect(one.get()).toMatchObject({ photos: [{ tag: null }] });
    expect(one.get().photosGone).toBeUndefined();
  });

  it('the page says whose they are, before any name is known or while none can be had', () => {
    const one = new PostDraft();
    expect(one.get().known).toBeUndefined();
    one.drawnFor(null); // a visitor's page
    expect(one.get().known).toBeUndefined();
    one.drawnFor('Alo');
    expect(one.get().known).toBe(true);
    one.add(photo('first'));
    one.readBy('Alo', PAGE); // the name, an hour later
    expect(one.get().photos).toHaveLength(1);
    one.close();
    one.readBy('Badal');
    expect(one.get()).toMatchObject({ photos: [], photosGone: 'another' });
  });

  it('the page is drawn anew for another member: theirs go. Said once more it is no news, and who was heard since counts', () => {
    const one = new PostDraft();
    one.drawnFor('Alo');
    one.add(photo('first'));
    one.drawnFor('Badal');
    expect(one.get()).toMatchObject({ photos: [], photosGone: 'another' });
    one.readBy('Chandan'); // in another tab, while this page stands
    one.add(photo('second'));
    one.drawnFor('Badal'); // the sheet opens again, on the same page
    expect(one.get().photos).toHaveLength(1);
    one.drawnFor(null); // signed out, and nobody is in
    expect(one.get().photos).toHaveLength(1);
    one.drawnFor('Alo');
    expect(one.get().photos).toEqual([]);
  });

  it('nobody’s are the next member’s: taken before it was known whose they are, they go', async () => {
    const one = new PostDraft();
    one.add(photo('first'));
    one.readBy('Alo', PAGE);
    expect(one.get()).toMatchObject({ known: true, photos: [], photosGone: 'another' });
    postAnswers = [says(409, 'another_member')];
    one.write('এক');
    await one.send(PAGE);
    expect(one.get().known, 'somebody else is in, and has not been heard yet').toBeUndefined();
    one.readBy('Badal', PAGE);
    expect(one.get().known).toBe(true);
  });

  it('another member signs in while the second photo is on its way, and that breaks: the next tap sends no photo of the first one', async () => {
    photoAnswers = [took(), 'silent'];
    ids = 0;
    const one = draft('এক', 'a', 'b');
    one.readBy('Alo', PAGE);
    const sending = one.send(PAGE);
    await vi.advanceTimersByTimeAsync(0);
    expect(names()).toEqual(['a', 'b']);
    one.readBy('Badal', PAGE);
    expect(one.get().photos, 'they stand still while they are on their way').toHaveLength(2);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await sending).toEqual({ key: 'network' });
    expect(one.get()).toMatchObject({ words: 'এক', photos: [], photosGone: 'another' });
    await one.send(PAGE);
    expect(names()).toEqual(['a', 'b', 'post']);
    expect(posts()[0]).not.toHaveProperty('photos');
    expect(whose).toEqual(['Alo', 'Alo', 'Badal']);
  });

  it.each<[string, () => void, string[]]>([
    ['at the first photo', () => (photoAnswers = [says(409, 'another_member')]), ['a']],
    ['at the post', () => (postAnswers = [says(409, 'another_member')]), ['a', 'b', 'post']],
  ])('two windows, and the sheet has not heard of it: the server refuses, %s, and the photos go', async (_, refuses, left) => {
    refuses();
    const one = draft('এক', 'a', 'b');
    one.readBy('Alo', PAGE);
    expect(await one.send(PAGE)).toEqual({ key: 'another' });
    expect(names()).toEqual(left);
    expect(one.get()).toMatchObject({ words: 'এক', photos: [], photosGone: 'another', problem: { key: 'another' }, sending: false });
    one.readBy('Badal', PAGE); // the sheet asks at once
    expect(one.get()).toMatchObject({ photosGone: 'another', problem: { key: 'another' } });
  });

  it('refused with the sheet closed: it says that they are gone when it opens again', async () => {
    postAnswers = [says(409, 'another_member')];
    const one = draft('এক', 'a');
    one.readBy('Alo', PAGE);
    const sending = one.send(PAGE);
    one.close();
    await sending;
    one.open();
    one.readBy('Badal', PAGE);
    expect(one.get()).toMatchObject({ words: 'এক', photos: [], photosGone: 'another', problem: null });
  });

  it('posted while another member signs in: they went in the name of the one who took them, and the next ones are the other’s', async () => {
    const one = draft('এক', 'a');
    one.readBy('Alo', PAGE);
    const sending = one.send(PAGE);
    one.readBy('Badal', PAGE);
    await sending;
    expect(whose).toEqual(['Alo', 'Alo']);
    one.add(photo('b'));
    postAnswers = ['cut'];
    await one.send(PAGE);
    expect(one.get()).toMatchObject({ photos: [{ photoId: 'photo-2' }] });
    expect(whose.slice(2)).toEqual(['Badal', 'Badal']);
  });
});
