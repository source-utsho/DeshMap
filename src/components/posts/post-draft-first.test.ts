import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HerePage, PostPage } from '@/lib/posts/types';
import { PostDraft, type TakenPhoto } from './post-draft';

// The photo first, then which work it is of (docs/specs/network-3-posts, C15, C16; PLAN §2 u): "None of
// these", "Pin it here" and the answer to "Is this the site?" in the draft of a post. The screen is
// e2e/net3-camera-first.spec.ts; words and photos are post-draft.test.ts and post-draft-photos.test.ts.

const WORK: PostPage = { kind: 'work', id: 'T-1048576', name: 'কাপাসিয়ার সেতু' };
const OTHER: PostPage = { kind: 'work', id: 'C-2721867', name: 'আরেকটি কাজ' };
const PLACE: PostPage = { kind: 'place', id: 'U-166', name: 'কাপাসিয়া উপজেলা' };
const HERE: HerePage = { kind: 'here', id: '', name: 'যে ইউনিয়নে তোলা' };
const NOW = Date.UTC(2026, 11, 25, 8, 20, 30);
const SITE = { placeKey: 'typed:90570000:24120000', answer: 'yes' } as const;

type Answer = { status: number; body?: object } | 'cut' | 'silent';
let posts: Record<string, unknown>[];
let answers: Record<string, unknown>[];
/** Whose the answers were said to be. */
let answeredBy: (string | undefined)[];
let postAnswers: Answer[];
let siteAnswer: Answer;
let kept: Map<string, string>;

vi.mock('./photo-upload', () => {
  let n = 0;
  return { uploadPhoto: async () => ({ photoId: `photo-${++n}` }), overAt: () => 0 };
});

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  posts = [];
  answers = [];
  answeredBy = [];
  postAnswers = [{ status: 201, body: { id: 'e2ePostMade_0123456789', path: '/p/e2ePostMade_0123456789', state: 'public' } }];
  siteAnswer = { status: 201, body: { id: '7', status: 'pending' } };
  kept = new Map();
  const sessionStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  vi.stubGlobal('window', { sessionStorage, addEventListener: () => {}, removeEventListener: () => {}, location: { pathname: '/', search: '' } });
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('fetch', async (url: string, init: { body: string; headers: Record<string, string> }) => {
    const toPosts = url === '/api/posts';
    if (!toPosts) answeredBy.push(init.headers['x-deshmap-member']);
    (toPosts ? posts : answers).push(JSON.parse(init.body) as Record<string, unknown>);
    const answer = toPosts ? (postAnswers.length > 1 ? postAnswers.shift()! : postAnswers[0]!) : siteAnswer;
    if (answer === 'cut') throw new TypeError('cut');
    if (answer === 'silent') return new Promise(() => {});
    return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status, headers: { 'content-type': 'application/json' } });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const taken = (accuracy = 12, more: Partial<TakenPhoto> = {}): TakenPhoto => ({ picture: new Blob(['x']), position: { lat: 24.12, lng: 90.57, accuracy, at: NOW }, takenAt: NOW, ...more });
const withPhoto = (accuracy = 12) => {
  const draft = new PostDraft();
  draft.drawnFor('one'); // the page says so, before any name is there
  draft.add(taken(accuracy));
  draft.open();
  return draft;
};
const made = (more: object = {}): Answer => ({ status: 201, body: { id: 'e2ePostMade_0123456789', state: 'public', ...more } });
const photosOf = (post: Record<string, unknown>) => post.photos as Record<string, unknown>[];

describe('"None of these"', () => {
  it('says only that the page is where the photo was taken', async () => {
    const draft = withPhoto(300);
    draft.turnTo(HERE);
    expect(await draft.send(HERE)).toMatchObject({ id: 'e2ePostMade_0123456789', state: 'public' });
    expect(posts[0]!.page).toEqual({ kind: 'here' });
    expect(photosOf(posts[0]!)[0]).toMatchObject({ position: { lat: 24.12, lng: 90.57, accuracy: 300, at: NOW }, takenAt: NOW });
  });

  it('its words wait in the tab as those of any page, and come back for it', async () => {
    postAnswers = ['cut'];
    const draft = withPhoto();
    draft.readBy('e2e', HERE);
    draft.turnTo(HERE);
    draft.write('রাস্তার পাশে');
    expect(await draft.send(HERE)).toEqual({ key: 'network' });
    expect(kept.get('deshmap.words')).not.toContain('24.12');
    const later = new PostDraft();
    later.readBy('e2e', PLACE);
    expect(later.get().words).toBe('');
    later.readBy('e2e', HERE);
    expect(later.get().words).toBe('রাস্তার পাশে');
    expect(new PostDraft().pageOfWords()).toBeNull(); // taken
  });
});

describe('"Pin it here"', () => {
  it('goes with the photo it was ticked for, and with no other', async () => {
    const draft = withPhoto(40);
    draft.add(taken(8));
    const [first, second] = draft.get().photos;
    draft.turnTo(WORK);
    draft.pin(second!.id);
    draft.pin(first!.id);
    expect(draft.get().photos.map((p) => p.pinHere)).toEqual([true, false]);
    postAnswers = [made({ pinOffered: true })];
    expect(await draft.send(WORK)).toMatchObject({ pin: 'waits' });
    expect(photosOf(posts[0]!).map((p) => p.pinHere)).toEqual([true, undefined]);
    expect(draft.get().sent).toMatchObject({ pin: 'waits' });
  });

  it('is off again when the post is for another work, or for no work', async () => {
    const draft = withPhoto();
    for (const page of [OTHER, PLACE, HERE, null]) {
      draft.turnTo(WORK);
      draft.pin(draft.get().photos[0]!.id);
      draft.answerSite(SITE);
      draft.turnTo(page);
      expect([draft.get().photos[0]!.pinHere, draft.get().site], String(page?.kind)).toEqual([false, undefined]);
    }
    draft.turnTo(OTHER);
    await draft.send(OTHER);
    expect(photosOf(posts[0]!)[0]).not.toHaveProperty('pinHere');
    expect(answers).toEqual([]);
  });

  it('goes with its photo when that is taken away', async () => {
    const draft = withPhoto();
    draft.add(taken());
    draft.turnTo(WORK);
    draft.pin(draft.get().photos[0]!.id);
    draft.remove(draft.get().photos[0]!.id);
    await draft.send(WORK);
    expect(photosOf(posts[0]!)).toEqual([expect.not.objectContaining({ pinHere: true })]);
  });

  it('is said to be not taken when the server says so, and nothing is said of it when only the second try got an answer', async () => {
    const draft = withPhoto();
    draft.turnTo(WORK);
    draft.pin(draft.get().photos[0]!.id);
    postAnswers = [made({ pinOffered: false })];
    expect(await draft.send(WORK)).toMatchObject({ pin: 'notTaken' });

    const again = withPhoto();
    again.turnTo(WORK);
    again.pin(again.get().photos[0]!.id);
    postAnswers = ['cut', { status: 200, body: { id: 'e2ePostMade_0123456789', state: 'public' } }];
    expect(await again.send(WORK)).toEqual({ key: 'network' });
    expect(again.get().photos[0]!.pinHere).toBe(true);
    const became = await again.send(WORK);
    expect(became).toMatchObject({ state: 'public' });
    expect((became as { pin?: string }).pin).toBeUndefined();
    expect(posts.at(-1)!.key).toBe(posts.at(-2)!.key);
  });
});

describe('the answer to "Is this the site?"', () => {
  const answered = () => {
    const draft = withPhoto();
    draft.turnTo(WORK);
    draft.answerSite(SITE);
    return draft;
  };

  it('goes once the post is there, for that work, and says no position', async () => {
    const draft = answered();
    const states: unknown[] = [];
    draft.subscribe(() => states.push(draft.get().sent?.site));
    expect(await draft.send(WORK)).toMatchObject({ state: 'public', site: 'waits' });
    expect(answers).toEqual([{ kind: 'confirm', recordId: WORK.id, ...SITE }]);
    expect(answeredBy).toEqual(['one']); // theirs, whoever is signed in by then
    expect(states).toContain('going'); // "Posted" does not wait for it
    expect(draft.get().sent).toMatchObject({ site: 'waits' });
    expect(draft.get().site).toBeUndefined();
  });

  it('does not go when the post did not: it waits for the next try', async () => {
    postAnswers = ['cut', made()];
    const draft = answered();
    await draft.send(WORK);
    expect(answers).toEqual([]);
    expect(draft.get().site).toEqual(SITE);
    await draft.send(WORK);
    expect(answers).toHaveLength(1);
  });

  it.each([
    ['failed', { status: 429, body: { type: 'too_many_pending' } }],
    ['failed', { status: 409, body: { type: 'another_member' } }],
    ['unheard', 'cut'], // it may have arrived
    ['already', { status: 409, body: { type: 'already_answered' } }],
  ] as const)('%s: the post stands, and what became of the answer is said (%j)', async (site, answer) => {
    siteAnswer = answer as Answer;
    const draft = answered();
    expect(await draft.send(WORK)).toMatchObject({ id: 'e2ePostMade_0123456789', state: 'public', site });
    expect(draft.get().problem).toBeNull();
  });

  it('is said to be not known when nothing comes back, and not sent when there was no connection to send it by', async () => {
    siteAnswer = 'silent';
    const became = answered().send(WORK);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(await became).toMatchObject({ site: 'unheard' });

    const draft = answered();
    draft.subscribe(() => draft.get().sent && vi.stubGlobal('navigator', { onLine: false }));
    expect(await draft.send(WORK)).toMatchObject({ state: 'public', site: 'failed' });
    expect(answers).toHaveLength(1); // the first one's
  });
});

it('after a post the next photo is for no page yet, and another member finds neither photo nor answer', async () => {
  const draft = withPhoto();
  draft.turnTo(WORK);
  expect(draft.pageOfWords()).toEqual(WORK);
  await draft.send(WORK);
  draft.add(taken());
  expect(draft.pageOfWords()).toBeNull();
  draft.turnTo(WORK);
  draft.readBy('one', WORK);
  draft.answerSite(SITE);
  draft.readBy('another', WORK);
  expect(draft.get()).toMatchObject({ photos: [], photosGone: 'another', site: undefined });
});

describe('which page the next photo is for', () => {
  const chosen = () => {
    const draft = withPhoto();
    draft.turnTo(WORK);
    return draft;
  };

  it('is asked again when nothing was left as the sheet closed: it can be of another work', () => {
    const draft = chosen();
    draft.remove(draft.get().photos[0]!.id);
    draft.close();
    draft.add(taken());
    expect(draft.pageOfWords()).toBeNull();
  });

  it('is asked again of another member, whose photo it is, and stays with the words that are there', () => {
    for (const words of ['', 'রাস্তার পাশে']) {
      const draft = chosen();
      draft.write(words);
      draft.close();
      draft.readBy('another'); // at the shutter
      expect(draft.get()).toMatchObject({ words, photos: [], photosGone: 'another' });
      draft.add(taken());
      expect(draft.pageOfWords()).toEqual(words ? WORK : null);
    }
  });

  it('is not asked while the sheet is open, nor of a photo that joins another one', () => {
    const draft = chosen();
    draft.remove(draft.get().photos[0]!.id);
    draft.add(taken());
    expect(draft.pageOfWords()).toEqual(WORK);
    draft.close();
    draft.add(taken());
    expect(draft.pageOfWords()).toEqual(WORK);
  });

  it('is the one just chosen, though React closes each sheet once as it opens, in development', () => {
    const draft = new PostDraft('one');
    draft.turnTo(WORK);
    draft.open();
    draft.close();
    draft.open();
    draft.add(taken());
    draft.close();
    expect(draft.pageOfWords()).toEqual(WORK);
  });
});

it('the camera on a page of its own knows whose photo it is before the sheet does, and takes no words that wait', async () => {
  postAnswers = ['cut'];
  const first = withPhoto();
  first.readBy('one', WORK);
  first.write('সেতুর রেলিং ভাঙা');
  await first.send(WORK);

  const draft = withPhoto();
  draft.readBy('one');
  expect(draft.get()).toMatchObject({ words: '', photos: [{}] });
  draft.readBy('one', WORK);
  expect(draft.get()).toMatchObject({ words: 'সেতুর রেলিং ভাঙা', photos: [{}] });

  const theirs = withPhoto();
  theirs.readBy('another', WORK);
  expect(theirs.get()).toMatchObject({ words: '', photos: [], photosGone: 'another' });
});

it('an answer was lost, and then the pin was ticked or the page was turned: no second post, and it says so', async () => {
  const there: Answer = { status: 200, body: { id: 'e2ePostMade_0123456789', state: 'public' } };
  const changes: [(draft: PostDraft) => void, PostPage | HerePage][] = [
    [(draft) => draft.pin(draft.get().photos[0]!.id), WORK],
    [(draft) => draft.turnTo(HERE), HERE],
  ];
  for (const [change, page] of changes) {
    postAnswers = ['cut', there, made()];
    const draft = withPhoto();
    draft.turnTo(WORK);
    draft.answerSite(SITE);
    expect(await draft.send(WORK)).toEqual({ key: 'network' });
    change(draft);
    expect(await draft.send(page)).toEqual({ key: 'already', post: 'e2ePostMade_0123456789' });
    expect(posts.at(-1)!.key).toBe(posts.at(-2)!.key);
    // Nothing was said of the site: that goes with the post it stands beside.
    expect(answers).toEqual([]);
    expect(draft.get().photos).toHaveLength(1);
    // Sent once more it is another post, under a key of its own.
    expect(await draft.send(page)).toMatchObject({ state: 'public' });
    expect(posts.at(-1)!.key).not.toBe(posts.at(-2)!.key);
    answers.length = 0;
  }
});
