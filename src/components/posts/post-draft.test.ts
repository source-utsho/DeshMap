import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDENTITY_ID } from '@/lib/identity/token';
import { keepIntent } from '@/lib/posts/intent';
import { keepWords, takeWords } from '@/lib/posts/kept-words';
import type { PostPage } from '@/lib/posts/types';
import { PostDraft } from './post-draft';

// What the post sheet does with the words, the key and the answers (docs/specs/network-3-posts, C5,
// C6, C8). The screen is e2e/net3-post-sheet.spec.ts.

const PAGE: PostPage = { kind: 'place', id: 'U-166', name: 'কাপাসিয়া উপজেলা' };
const NOW = Date.UTC(2026, 11, 25, 8, 20, 30); // 2:20:30 pm in Dhaka

type Answer = Response | 'cut' | 'silent';
/** What was sent, and the answers to come: the last one is given again and again. */
let sent: { url: string; method: string; body: { key: string; page: unknown; body: string } }[];
let answers: Answer[];
/** Whose each was, by the header that says so. */
let whose: (string | null)[];

const json = (status: number, body: object, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': status < 400 ? 'application/json' : 'application/problem+json', ...headers } });
const made = (id = 'AbCdEfGhIjKlMnOpQrStUv', state = 'public', status = 201) => json(status, { id, path: `/p/${id}`, state });
const problem = (status: number, type: string, retryAfter?: number) => json(status, { type, title: type, status, ...(retryAfter ? { retryAfter } : {}) });
const keys = () => sent.map((one) => one.body.key);

function draft(words = 'রাস্তার কাজ বন্ধ'): PostDraft {
  const one = new PostDraft();
  one.open(); // a sheet shows it
  one.write(words);
  return one;
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  sent = [];
  whose = [];
  answers = [made()];
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    whose.push(new Headers(init.headers).get('x-deshmap-member'));
    sent.push({ url, method: init.method!, body: JSON.parse(init.body as string) });
    const answer = answers.length > 1 ? answers.shift()! : answers[0]!;
    if (answer === 'cut') throw new TypeError('Failed to fetch');
    if (answer === 'silent') return new Promise<Response>((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason)));
    return answer.clone();
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('sending', () => {
  it('sends the page and the words, and says what became of the post', async () => {
    const one = draft('<b>শুরু</b>\nhttps://example.com');
    // A page that comes with more than its kind and id: the address refuses anything else.
    await one.send(PAGE);
    expect(sent).toEqual([{ url: '/api/posts', method: 'POST', body: { key: expect.stringMatching(IDENTITY_ID), page: { kind: 'place', id: 'U-166' }, body: '<b>শুরু</b>\nhttps://example.com' } }]);
    expect(one.get()).toEqual({ words: '', photos: [], upload: null, sending: false, problem: null, sent: { id: 'AbCdEfGhIjKlMnOpQrStUv', state: 'public' } });
  });

  it('gives the state as it is: only the sheet says what is live', async () => {
    answers = [made('AbCdEfGhIjKlMnOpQrStUv', 'waiting')];
    const one = draft();
    await one.send(PAGE);
    expect(one.get().sent).toEqual({ id: 'AbCdEfGhIjKlMnOpQrStUv', state: 'waiting' });
  });

  it('sends once for two taps, and lets nobody change the words meanwhile', async () => {
    const one = draft('এক');
    const both = [one.send(PAGE), one.send(PAGE)];
    expect(one.get()).toMatchObject({ sending: true, words: 'এক' });
    one.write('দুই');
    expect(one.get().words).toBe('এক');
    await Promise.all(both);
    expect(sent).toHaveLength(1);
  });

  it('sends nothing when there is nothing to see, or too much', async () => {
    for (const words of ['', ' \n\u200b ', 'ক্ষ'.repeat(501), '👨‍👩‍👧‍👦'.repeat(400)]) {
      const one = draft(words);
      await one.send(PAGE);
      expect(one.get()).toMatchObject({ words, sending: false, sent: null });
    }
    expect(sent).toEqual([]);
    await draft('ক্ষ'.repeat(500)).send(PAGE);
    expect(sent).toHaveLength(1);
  });

  it('tells whoever looks of each change', async () => {
    const one = draft();
    const seen = vi.fn();
    const stop = one.subscribe(seen);
    await one.send(PAGE);
    expect(seen).toHaveBeenCalledTimes(2); // on its way, there
    stop();
    one.write('x');
    expect(seen).toHaveBeenCalledTimes(2);
  });
});

describe('a sheet that was closed while the post was on its way', () => {
  it('whoever sent it hears that it is there, and the sheet that opens next begins anew', async () => {
    const one = draft();
    const became = one.send(PAGE);
    one.close();
    expect(await became).toEqual({ id: 'AbCdEfGhIjKlMnOpQrStUv', state: 'public' });
    expect(one.get()).toEqual({ words: '', photos: [], upload: null, sending: false, problem: null, sent: null });
  });

  it('or what went wrong, and the words are there', async () => {
    answers = ['cut'];
    const one = draft('এক');
    const became = one.send(PAGE);
    one.close();
    expect(await became).toEqual({ key: 'network' });
    expect(one.get()).toMatchObject({ words: 'এক', sending: false });
    one.open();
    expect(one.get()).toEqual({ words: 'এক', photos: [], upload: null, sending: false, problem: null, sent: null });
  });

  it('opened again while it is still on its way, the sheet hears it itself', async () => {
    const one = draft();
    const became = one.send(PAGE);
    one.close();
    one.open();
    expect(one.get().sending).toBe(true);
    await became;
    expect(one.get().sent).not.toBeNull();
    one.close();
    expect(one.get().sent).toBeNull(); // not said again by the next one
  });
});

describe('the key: one post, however often it is sent, until it is known to be there', () => {
  it.each<[string, Answer]>([
    ['the connection broke', 'cut'],
    ['our own server failed', problem(500, 'http_500')],
    ['a server on the way answered for it', new Response('<html>502</html>', { status: 502 })],
    ['a page of the network’s own came instead (a hotel’s sign-in)', new Response('<html>Welcome</html>', { status: 200 })],
    ['an answer without an address came', json(200, {})],
    // Said before the server looks the key up: a try before may have made the post.
    ['signed out meanwhile', problem(401, 'signed_out')],
    ['at the limit of the network address', problem(429, 'rate_limited', 60)],
    ['blocked', problem(403, 'blocked')],
  ])('stays when %s', async (_, lost) => {
    answers = [lost, lost, made()];
    const one = draft();
    await one.send(PAGE);
    expect(one.get()).toMatchObject({ words: 'রাস্তার কাজ বন্ধ', sending: false, sent: null });
    expect(one.get().problem).not.toBeNull();
    await one.send(PAGE);
    await one.send(PAGE);
    expect(one.get().sent).not.toBeNull();
    expect(new Set(keys()).size).toBe(1);
    expect(sent).toHaveLength(3);
  });

  it('stays when no answer comes in half a minute, and then the member can try again', async () => {
    answers = ['silent', made()];
    const one = draft();
    const waiting = one.send(PAGE);
    await vi.advanceTimersByTimeAsync(29_000);
    expect(one.get().sending).toBe(true);
    await vi.advanceTimersByTimeAsync(2_000);
    await waiting;
    expect(one.get()).toMatchObject({ sending: false, problem: { key: 'network' } });
    await one.send(PAGE);
    expect(keys()[1]).toBe(keys()[0]);
  });

  it('stays for other words and another page too, or the first try could stand beside them', async () => {
    answers = ['cut', 'cut', 'cut', made()];
    const one = draft('এক');
    await one.send(PAGE);
    one.write('এক, দুই');
    await one.send(PAGE);
    await one.send({ kind: 'place', id: 'U-402', name: 'কালীগঞ্জ' });
    await one.send(PAGE);
    expect(new Set(keys()).size).toBe(1);
    // None of the tries before had arrived: this one is the post.
    expect(one.get()).toMatchObject({ words: '', problem: null, sent: { state: 'public' } });
  });

  it('an earlier try had made the post: what was changed since stays here, and is said to be in no post', async () => {
    const before = () => made('OfTheFirstTry_________', 'public', 200);
    answers = ['cut', before(), made()];
    const one = draft('এক');
    await one.send(PAGE);
    one.write('এক, দুই');
    expect(await one.send(PAGE)).toEqual({ key: 'already', post: 'OfTheFirstTry_________' });
    expect(one.get()).toMatchObject({ words: 'এক, দুই', sending: false, sent: null, problem: { key: 'already' } });
    expect(keys()[1]).toBe(keys()[0]);
    one.write('এক, দুই, তিন');
    expect(one.get().problem, 'it stays said').toMatchObject({ key: 'already' });
    // “Post” once more is a second post, and the member knows it.
    await one.send(PAGE);
    expect(keys()[2]).not.toBe(keys()[0]);
    expect(one.get().sent).not.toBeNull();
  });

  it('or it had made just this one: then it is posted, and nothing more is to be said', async () => {
    answers = ['cut', 'cut', made('x', 'public', 200)];
    const one = draft('এক');
    await one.send(PAGE);
    one.write('এক, দুই');
    one.write('এক '); // a space at the end is no change: the server takes it off
    await one.send(PAGE);
    await one.send(PAGE);
    expect(one.get()).toMatchObject({ words: '', problem: null, sent: { id: 'x' } });
  });

  it('which of two unlike tries has made it is not known, and it says so also for the words of the last', async () => {
    answers = ['cut', 'cut', made('x', 'public', 200)];
    const one = draft('এক');
    await one.send(PAGE);
    one.write('দুই');
    await one.send(PAGE);
    expect(await one.send(PAGE)).toEqual({ key: 'already', post: 'x' });
  });

  it.each<[string, Answer]>([
    ['the page is gone', problem(404, 'no_such_page')],
    ['a member’s own limit', problem(429, 'posts_per_hour', 600)],
  ])('a refusal that comes after the look for the key says that no try has made one: %s', async (_, refusal) => {
    answers = [refusal, 'cut', made('x', 'public', 200)];
    const one = draft('এক');
    await one.send(PAGE);
    one.write('দুই');
    await one.send(PAGE);
    await one.send(PAGE);
    expect(one.get()).toMatchObject({ words: '', sent: { id: 'x' } });
    expect(new Set(keys()).size).toBe(1);
  });

  it('is another once the post is there: the same words again are a new post', async () => {
    const one = draft('এক');
    await one.send(PAGE);
    one.write('এক');
    await one.send(PAGE);
    expect(sent).toHaveLength(2);
    expect(keys()[1]).not.toBe(keys()[0]);
  });
});

describe('what went wrong', () => {
  it.each<[string, Answer, string]>([
    ['the connection broke', 'cut', 'network'],
    ['a server error', problem(500, 'http_500'), 'failed'],
    ['posts switched off meanwhile', problem(404, 'not_found'), 'failed'],
    ['not from our own page', problem(403, 'forbidden'), 'failed'],
    ['signed out', problem(401, 'signed_out'), 'signedOut'],
    ['blocked', problem(403, 'blocked'), 'blocked'],
    ['another member', problem(409, 'another_member'), 'another'],
    ['the page is gone', problem(404, 'no_such_page'), 'gone'],
  ])('%s: its own line, and the words stay', async (_, answer, key) => {
    answers = [answer];
    const one = draft();
    await one.send(PAGE);
    expect(one.get()).toEqual({ words: 'রাস্তার কাজ বন্ধ', photos: [], upload: null, sending: false, problem: { key }, sent: null });
  });

  it('without a connection nothing is sent', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const one = draft();
    await one.send(PAGE);
    expect(sent).toEqual([]);
    expect(one.get()).toMatchObject({ words: 'রাস্তার কাজ বন্ধ', problem: { key: 'offline' } });
  });

  it('at a limit: from when the member can post again, to the minute', async () => {
    // 14:20:30 in Dhaka. The answer was a second or two on its way, either way of the full minute.
    const nextHour = Date.UTC(2026, 11, 25, 9, 0);
    for (const seconds of [2_368, 2_370, 2_372]) {
      answers = [problem(429, 'posts_per_hour', seconds)];
      const one = draft();
      await one.send(PAGE);
      expect(one.get().problem).toEqual({ key: 'hour', from: nextHour });
    }
    answers = [problem(429, 'posts_per_day', 9 * 3600 + 39 * 60 + 30)];
    const day = draft();
    await day.send(PAGE);
    expect(day.get().problem).toEqual({ key: 'day', from: Date.UTC(2026, 11, 25, 18, 0) }); // midnight in Dhaka
    // The network address's limit says it in a header only, and one without a time still has its line.
    answers = [json(429, { type: 'rate_limited' }, { 'retry-after': '90' })];
    const address = draft();
    await address.send(PAGE);
    expect(address.get().problem).toEqual({ key: 'address', from: Date.UTC(2026, 11, 25, 8, 22) });
    answers = [new Response('slow down', { status: 429 })];
    await address.send(PAGE);
    expect(address.get().problem).toMatchObject({ key: 'address', from: expect.any(Number) });
  });

  it('goes when the words change, if it was about that try, and stays if it is about the member or the page', async () => {
    for (const [answer, stays] of [
      ['cut', false],
      [problem(500, 'x'), false],
      [problem(401, 'signed_out'), true],
      [problem(403, 'blocked'), true],
      [problem(409, 'another_member'), true],
      [problem(404, 'no_such_page'), true],
      [problem(429, 'posts_per_hour', 600), true],
    ] as const) {
      answers = [answer];
      const one = draft();
      await one.send(PAGE);
      one.write('অন্য কথা');
      expect(one.get().problem !== null).toBe(stays);
    }
  });

  it('is looked at anew when the sheet opens again: the words are there, and only a limit still running is said', async () => {
    answers = [problem(429, 'posts_per_hour', 600)];
    const one = draft();
    await one.send(PAGE);
    one.open();
    expect(one.get().problem).toMatchObject({ key: 'hour' });
    vi.setSystemTime(NOW + 11 * 60_000);
    one.open();
    expect(one.get()).toEqual({ words: 'রাস্তার কাজ বন্ধ', photos: [], upload: null, sending: false, problem: null, sent: null });

    answers = [problem(403, 'blocked'), made()];
    await one.send(PAGE);
    one.open();
    expect(one.get()).toMatchObject({ words: 'রাস্তার কাজ বন্ধ', problem: null });
    await one.send(PAGE);
    expect(one.get().sent).not.toBeNull();
    one.open();
    expect(one.get()).toEqual({ words: '', photos: [], upload: null, sending: false, problem: null, sent: null });
  });
});

/** What a browser keeps for one tab. */
const tab = () => {
  const kept = new Map<string, string>();
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), kept };
};

describe('the words of somebody who leaves the page to sign in on Facebook', () => {
  it('are kept if the page is left with “Post” still tapped, on the map too; not if the Join sheet was closed, or the post sheet is open again', () => {
    for (const [address, tapped, again, words] of [
      ['/place/U-166?do=post', '/place/U-166', false, 'এক'],
      ['/?place=U-166&do=post', '/?place=U-166', false, 'এক'],
      ['/place/U-166', null, false, null],
      ['/place/U-166', '/place/U-166', true, null],
    ] as const) {
      const { pathname, search } = new URL(address, 'https://deshmap.invalid');
      const leaving = new Set<() => void>();
      vi.stubGlobal('window', {
        location: { pathname, search },
        sessionStorage: tab(),
        addEventListener: (_: 'pagehide', act: () => void) => leaving.add(act),
        removeEventListener: (_: 'pagehide', act: () => void) => leaving.delete(act),
      });
      if (tapped) keepIntent('post', tapped);
      const one = draft('এক');
      one.leaveToSignIn(PAGE);
      one.close();
      if (again) one.open();
      for (const act of leaving) act();
      expect(takeWords(PAGE, 'whoever has signed in')?.words ?? null, address).toBe(words);
    }
  });
});

describe('the page is left while a post is on its way, or before anybody knows that it is there', () => {
  let store: ReturnType<typeof tab>;
  beforeEach(() => {
    store = tab();
    vi.stubGlobal('window', { sessionStorage: store });
  });
  /** The page is opened anew, and its sheet, by this member. */
  const again = (name = 'Alo') => {
    const one = new PostDraft();
    one.open();
    one.readBy(name, PAGE);
    return one;
  };
  const by = (name: string, words: string) => {
    const one = again(name);
    one.write(words);
    return one;
  };

  it('the words are there again, and go under the same key: one post, whatever became of the first try', async () => {
    answers = ['silent', made()];
    void by('Alo', 'এক').send(PAGE); // “Posting…”, and the page is loaded again
    const one = again();
    expect(one.get()).toEqual({ words: 'এক', photos: [], upload: null, sending: false, problem: null, sent: null, known: true });
    expect(store.kept.size).toBe(0);
    await one.send(PAGE);
    expect(keys()[1]).toBe(keys()[0]);
    expect(store.kept.size).toBe(0); // it is there: nothing waits any more
    expect(again().get().words).toBe('');
  });

  it('so are they when no answer came, or a refusal, and the page is left after that', async () => {
    for (const answer of ['cut', problem(401, 'signed_out'), problem(429, 'posts_per_hour', 600)] as const) {
      sent = [];
      answers = [answer, made()];
      await by('Alo', 'এক').send(PAGE);
      const one = again();
      expect(one.get().words).toBe('এক');
      await one.send(PAGE);
      expect(keys()[1]).toBe(keys()[0]);
    }
  });

  it('they wait for whoever wrote them, on their page, and give way to newer ones', async () => {
    answers = ['cut'];
    await by('Alo', 'এক').send(PAGE);
    const elsewhere = new PostDraft();
    elsewhere.open();
    elsewhere.readBy('Alo', { kind: 'firm', id: '7' });
    expect(elsewhere.get().words).toBe('');
    const quick = new PostDraft();
    quick.open();
    quick.write('দুই'); // typed before the name came
    quick.readBy('Alo', PAGE);
    expect(quick.get().words).toBe('দুই');
    expect(again('Badal').get().words).toBe('');
    expect(again('Alo').get().words).toBe('');
  });

  it('what the member takes out does not come back', async () => {
    answers = ['cut'];
    const one = by('Alo', 'এক');
    await one.send(PAGE);
    one.write('এ');
    expect(store.kept.size).toBe(1);
    one.write('');
    expect(store.kept.size).toBe(0);
  });

  it('unlike tries, and the page left: the key waits with the words, and what came of the first is still said', async () => {
    answers = ['cut', 'cut', made('x', 'public', 200)];
    const one = by('Alo', 'এক');
    await one.send(PAGE);
    one.write('দুই');
    await one.send(PAGE);
    const back = again();
    expect(back.get().words).toBe('দুই');
    expect(await back.send(PAGE)).toEqual({ key: 'already', post: 'x' });
    expect(new Set(keys()).size).toBe(1);
    // These words are in no post, and wait on, without the key of the one that is there.
    expect(JSON.parse([...store.kept.values()][0]!)).toEqual({ page: PAGE, words: 'দুই', by: 'Alo', at: NOW });
  });

  it('“signed out” goes once a name is there again: signed in, in another tab', async () => {
    answers = [problem(401, 'signed_out')];
    const one = by('Alo', 'এক');
    await one.send(PAGE);
    expect(one.get().problem).toEqual({ key: 'signedOut' });
    one.readBy('Alo', PAGE);
    expect(one.get()).toEqual({ words: 'এক', photos: [], upload: null, sending: false, problem: null, sent: null, known: true });
    answers = [problem(403, 'blocked')];
    await one.send(PAGE);
    one.readBy('Alo', PAGE);
    expect(one.get().problem).toEqual({ key: 'blocked' });
  });
});

// A sheet that stands on no page, as in the feed (card 13): the member chooses the page.
describe('the page of the words', () => {
  const other: PostPage = { kind: 'firm', id: '7', name: 'ABC Traders' };

  it('is remembered with the words, and without words the sheet asks again', async () => {
    const one = new PostDraft();
    one.turnTo(PAGE);
    expect(one.pageOfWords()).toBeNull(); // chosen, and closed before a word was typed
    one.open();
    one.write(' \n');
    one.close();
    expect(one.pageOfWords()).toBeNull(); // nor is a space one
    one.turnTo(PAGE);
    one.open();
    one.write('এক');
    one.close();
    expect(one.pageOfWords()).toEqual(PAGE);
    one.turnTo(null); // another one is being chosen
    expect(one.pageOfWords()).toBeNull();
    expect(one.get().words).toBe('এক');
    one.turnTo(other);
    one.open();
    expect(one.get().words).toBe('এক');
    await one.send(other);
    expect(sent.map((s) => s.body.page)).toEqual([{ kind: 'firm', id: '7' }]);
    expect(one.pageOfWords()).toBeNull();
  });

  it('comes back with words that waited for the way back, and they stay for that page', () => {
    const store = tab();
    vi.stubGlobal('window', { sessionStorage: store });
    keepWords({ page: PAGE, words: 'রাস্তা' });
    const one = new PostDraft();
    expect(one.pageOfWords()).toEqual(PAGE);
    one.open();
    one.readBy('Alo', PAGE);
    expect(one.get().words).toBe('রাস্তা');
    expect(store.kept.size).toBe(0);
    one.close();
    expect(one.pageOfWords()).toEqual(PAGE); // the sheet closed and opened again: still for that page
    keepWords({ page: other, words: 'x' }, Date.now() - 31 * 60_000, store);
    expect(new PostDraft().pageOfWords()).toBeNull();
  });
});

// The sheet hears who is signed in (./reader.ts); who that is, by a tag that is theirs alone, goes with
// every request, and the server refuses it when somebody else has signed in since.
describe('whose it is', () => {
  it('goes with the post: the one whose name the sheet showed when “Post” was tapped', async () => {
    answers = ['cut'];
    const one = draft('এক');
    one.readBy('Alo', PAGE);
    const sending = one.send(PAGE);
    one.readBy('Badal', PAGE); // while it is on its way
    await sending;
    await one.send(PAGE);
    expect(whose).toEqual(['Alo', 'Badal']);
  });

  it('refused, as another member is signed in: said until they are back, and the words stay', async () => {
    answers = [problem(409, 'another_member'), made()];
    const one = draft('এক');
    one.readBy('Alo', PAGE);
    expect(await one.send(PAGE)).toEqual({ key: 'another' });
    one.readBy('Badal', PAGE); // the sheet asks at once
    expect(one.get()).toMatchObject({ words: 'এক', problem: { key: 'another' } });
    one.readBy('Badal', PAGE);
    expect(one.get().problem).toEqual({ key: 'another' });
    one.readBy('Alo', PAGE);
    expect(one.get()).toMatchObject({ words: 'এক', problem: null });
    await one.send(PAGE);
    expect(whose).toEqual(['Alo', 'Alo']);
    expect(keys()[1]).toBe(keys()[0]);
  });

  it('what was said to one member is not said to the next: a limit, a block; that the page is gone is', async () => {
    for (const [answer, stays] of [
      [problem(429, 'posts_per_day', 600), false],
      [problem(403, 'blocked'), false],
      [problem(404, 'no_such_page'), true],
    ] as const) {
      answers = [answer];
      const one = draft('এক');
      one.readBy('Alo', PAGE);
      await one.send(PAGE);
      one.readBy('Alo', PAGE);
      expect(one.get().problem).not.toBeNull();
      one.readBy('Badal', PAGE);
      expect(one.get().problem !== null).toBe(stays);
    }
  });
});
