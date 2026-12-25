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
  #type = '';
  #retryAfter: number | undefined;
  constructor() {
    requests.push(this);
  }
  open(method: string, url: string) {
    this.#to = `${method} ${url}`;
  }
  setRequestHeader(name: string, value: string) {
    if (name === 'content-type') this.#type = value;
  }
  getResponseHeader = (name: string) => (name === 'retry-after' ? (this.#retryAfter?.toString() ?? null) : null);
  async send(picture: Blob) {
    expect(this.#to).toBe('POST /api/posts/photo');
    sent.push({ photo: await picture.text(), type: this.#type });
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
  requests = [];
  ids = 0;
  photoAnswers = [took()];
  ids = 0;
  postAnswers = [{ status: 201, body: { id: 'AbCdEfGhIjKlMnOpQrStUv', path: '/p/AbCdEfGhIjKlMnOpQrStUv', state: 'public' } }];
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('XMLHttpRequest', FakeRequest);
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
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

  it('a draft can begin with one that was taken before the sheet opened', () => {
    expect(new PostDraft(photo('first')).get().photos).toMatchObject([{ takenAt: NOW, tag: null, photoId: null }]);
    expect(new PostDraft().get().photos).toEqual([]);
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
    expect(one.get()).toEqual({ words: '', photos: [], upload: null, sending: false, site: null, problem: null, sent: { id: 'AbCdEfGhIjKlMnOpQrStUv', state: 'public' } });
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

  it('one more photo, or a mark, makes it another post: under another key, and only the new photo is sent', async () => {
    postAnswers = ['cut'];
    const one = draft('এক', 'a');
    await one.send(PAGE);
    one.add(photo('b'));
    expect(one.get().problem).toBeNull();
    await one.send(PAGE);
    one.mark(idOf(one, 0), 'after');
    await one.send(PAGE);
    expect(names()).toEqual(['a', 'post', 'b', 'post', 'post']);
    expect(new Set(posts().map((each) => each.key)).size).toBe(3);
  });

  it('blurred after a first try had sent it: the blurred one is sent, and goes into the post', async () => {
    postAnswers = ['cut', { status: 201, body: { id: 'x', state: 'public' } }];
    const one = draft('', 'clear', 'b');
    await one.send(PAGE);
    expect(one.get().photos.map((each) => each.photoId)).toEqual(['photo-1', 'photo-2']);
    one.blur(idOf(one, 0), new Blob(['blurred'], { type: 'image/jpeg' }));
    await one.send(PAGE);
    expect(names()).toEqual(['clear', 'b', 'post', 'blurred', 'post']);
    expect(posts()[1]).toMatchObject({ photos: [{ photoId: 'photo-3' }, { photoId: 'photo-2' }] });
  });

  it('the server has forgotten them (after a day), or another member signed in: then they are sent again', async () => {
    postAnswers = [says(409, 'photos_not_found'), { status: 201, body: { id: 'x', state: 'public' } }];
    const one = draft('', 'a', 'b');
    await one.send(PAGE);
    expect(one.get()).toMatchObject({ problem: { key: 'failed' }, photos: [{ photoId: null }, { photoId: null }] });
    await one.send(PAGE);
    expect(names()).toEqual(['a', 'b', 'post', 'a', 'b', 'post']);
    expect(one.get().sent).not.toBeNull();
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
    expect(JSON.parse(waits())).toEqual({ page, words: 'এক', by: 'Alo', at: NOW });
    // The first photo never got an answer. This time both do, and the post's own is lost.
    await vi.advanceTimersByTimeAsync(30_000);
    photoAnswers = [took()];
    postAnswers = ['cut'];
    await one.send(PAGE);
    expect(JSON.parse(waits())).toEqual({ page, words: 'এক', by: 'Alo', tried: { post: JSON.stringify({ page: { kind: 'work', id: 'T-1048576' }, body: 'এক' }), key: posts()[0]!.key }, at: expect.any(Number) });
    for (const never of ['photo', '24.1', '90.5', String(NOW)]) expect(waits().replace(/"at":\d+/, ''), never).not.toContain(never);
  });

  it('they are not a second post when the first one is there; with new photos they are another', async () => {
    postAnswers = ['cut'];
    await by('Alo', 'এক', 'a').send(PAGE);
    const left = waits();
    const [first] = posts();
    for (const [photos, same] of [[[], true], [['c'], false]] as const) {
      sent = [];
      store.kept.set('deshmap.words', left);
      const one = by('Alo', '', ...photos);
      expect(one.get().words).toBe('এক');
      await one.send(PAGE);
      expect(posts()[0]!.key === first!.key).toBe(same);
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
    expect(JSON.parse(words!)).toMatchObject({ words: 'এক' });
    for (const never of ['photo', '24.1', '90.5']) expect(words, never).not.toContain(never);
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
    expect(new PostDraft(photo('first')).pageOfWords()).toBeNull(); // taken before any page was chosen
  });

  it('go with the member who took them: under another name only the words are left', async () => {
    const one = new PostDraft(photo('first'));
    one.open();
    one.readBy('Alo', PAGE);
    one.write('এক');
    one.add(photo('second'));
    one.readBy('Alo', PAGE); // back from another tab, or signed in again
    expect(one.get().photos).toHaveLength(2);
    one.readBy('Badal', PAGE);
    expect(one.get()).toMatchObject({ words: 'এক', photos: [] });
    await one.send(PAGE);
    expect(names()).toEqual(['post']);
  });
});
