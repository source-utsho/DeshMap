import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDENTITY_ID } from '@/lib/identity/token';
import { keepIntent } from '@/lib/posts/intent';
import type { PostPage } from '@/lib/posts/types';
import { keepWords, keptPage, PostDraft, takeWords } from './post-draft';

// What the post sheet does with the words, the key and the answers (docs/specs/network-3-posts, C5,
// C6, C8). The screen is e2e/net3-post-sheet.spec.ts.

const PAGE: PostPage = { kind: 'place', id: 'U-166', name: 'কাপাসিয়া উপজেলা' };
const NOW = Date.UTC(2026, 11, 25, 8, 20, 30); // 2:20:30 pm in Dhaka

type Answer = Response | 'cut' | 'silent';
/** What was sent, and the answers to come: the last one is given again and again. */
let sent: { url: string; method: string; body: { key: string; page: unknown; body: string } }[];
let answers: Answer[];

const json = (status: number, body: object, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': status < 400 ? 'application/json' : 'application/problem+json', ...headers } });
const made = (id = 'AbCdEfGhIjKlMnOpQrStUv', state = 'public', status = 201) => json(status, { id, path: `/p/${id}`, state });
const problem = (status: number, type: string, retryAfter?: number) => json(status, { type, title: type, status, ...(retryAfter ? { retryAfter } : {}) });
const keys = () => sent.map((one) => one.body.key);

function draft(words = 'রাস্তার কাজ বন্ধ'): PostDraft {
  const one = new PostDraft();
  one.open(PAGE); // a sheet shows it
  one.write(words);
  return one;
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  sent = [];
  answers = [made()];
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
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
    expect(one.get()).toEqual({ words: '', sending: false, problem: null, sent: { id: 'AbCdEfGhIjKlMnOpQrStUv', state: 'public' } });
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
    expect(one.get()).toEqual({ words: '', sending: false, problem: null, sent: null });
  });

  it('or what went wrong, and the words are there', async () => {
    answers = ['cut'];
    const one = draft('এক');
    const became = one.send(PAGE);
    one.close();
    expect(await became).toEqual({ key: 'network' });
    expect(one.get()).toMatchObject({ words: 'এক', sending: false });
    one.open(PAGE);
    expect(one.get()).toEqual({ words: 'এক', sending: false, problem: null, sent: null });
  });

  it('opened again while it is still on its way, the sheet hears it itself', async () => {
    const one = draft();
    const became = one.send(PAGE);
    one.close();
    one.open(PAGE);
    expect(one.get().sending).toBe(true);
    await became;
    expect(one.get().sent).not.toBeNull();
    one.close();
    expect(one.get().sent).toBeNull(); // not said again by the next one
  });
});

describe('the key: one post for the same words, however often they are sent', () => {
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

  it('is another for other words or another page, and the same again for the words of the try before', async () => {
    answers = ['cut'];
    const one = draft('এক');
    await one.send(PAGE);
    one.write('এক, দুই');
    one.write('এক '); // a space at the end is no other post: the server takes it off
    await one.send(PAGE);
    one.write('এক, দুই');
    await one.send(PAGE);
    await one.send({ kind: 'place', id: 'U-402' });
    const [first, second, third, fourth] = keys();
    expect(second).toBe(first);
    expect(new Set([first, third, fourth]).size).toBe(3);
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
    ['the page is gone', problem(404, 'no_such_page'), 'gone'],
  ])('%s: its own line, and the words stay', async (_, answer, key) => {
    answers = [answer];
    const one = draft();
    await one.send(PAGE);
    expect(one.get()).toEqual({ words: 'রাস্তার কাজ বন্ধ', sending: false, problem: { key }, sent: null });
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
    one.open(PAGE);
    expect(one.get().problem).toMatchObject({ key: 'hour' });
    vi.setSystemTime(NOW + 11 * 60_000);
    one.open(PAGE);
    expect(one.get()).toEqual({ words: 'রাস্তার কাজ বন্ধ', sending: false, problem: null, sent: null });

    answers = [problem(403, 'blocked'), made()];
    await one.send(PAGE);
    one.open(PAGE);
    expect(one.get()).toMatchObject({ words: 'রাস্তার কাজ বন্ধ', problem: null });
    await one.send(PAGE);
    expect(one.get().sent).not.toBeNull();
    one.open(PAGE);
    expect(one.get()).toEqual({ words: '', sending: false, problem: null, sent: null });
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
      if (again) one.open(PAGE);
      for (const act of leaving) act();
      expect(takeWords(PAGE), address).toBe(words);
    }
  });

  it('come back once, on the same page, within half an hour', () => {
    const store = tab();
    keepWords(PAGE, 'রাস্তার\nকাজ', NOW, store);
    expect(takeWords(PAGE, NOW + 29 * 60_000, store)).toBe('রাস্তার\nকাজ');
    expect(store.kept.size).toBe(0);
    expect(takeWords(PAGE, NOW + 29 * 60_000, store)).toBeNull();
  });

  it('are thrown away on another page, later, or when they are not ours', () => {
    const store = tab();
    keepWords(PAGE, 'x', NOW, store);
    expect(takeWords({ kind: 'place', id: 'U-402' }, NOW, store)).toBeNull();
    expect(store.kept.size).toBe(0);
    keepWords(PAGE, 'x', NOW, store);
    expect(takeWords(PAGE, NOW + 31 * 60_000, store)).toBeNull();
    for (const odd of ['{', '7', 'null', '{"page":"place:U-166","at":1}', `{"page":{"kind":"place","id":"U-166"},"words":"x","at":${NOW}}`]) {
      store.setItem('deshmap.words', odd);
      expect(keptPage(NOW, store)).toBeNull();
      expect(takeWords(PAGE, NOW, store)).toBeNull();
      expect(store.kept.size).toBe(0);
    }
  });

  it('nothing is kept of nothing, and a browser without storage does without', () => {
    const store = tab();
    keepWords(PAGE, ' ', NOW, store);
    expect(store.kept.size).toBe(0);
    const refusing = {
      getItem: () => {
        throw new Error('no');
      },
      setItem: () => {
        throw new Error('no');
      },
      removeItem: () => {
        throw new Error('no');
      },
    };
    expect(() => keepWords(PAGE, 'x', NOW, refusing)).not.toThrow();
    expect(takeWords(PAGE, NOW, refusing)).toBeNull();
    expect(takeWords(PAGE, NOW, null)).toBeNull();
  });
});

// A sheet that stands on no page, as in the feed (card 13): the member chooses the page.
describe('the page of the words', () => {
  const other: PostPage = { kind: 'firm', id: '7', name: 'ABC Traders' };

  it('is remembered with the words, and without words the sheet asks again', async () => {
    const one = new PostDraft();
    one.turnTo(PAGE);
    expect(one.pageOfWords()).toBeNull(); // chosen, and closed before a word was typed
    one.open(PAGE);
    one.write('এক');
    one.close();
    expect(one.pageOfWords()).toEqual(PAGE);
    one.turnTo(null); // another one is being chosen
    expect(one.pageOfWords()).toBeNull();
    expect(one.get().words).toBe('এক');
    one.turnTo(other);
    one.open(other);
    expect(one.get().words).toBe('এক');
    await one.send(other);
    expect(sent.map((s) => s.body.page)).toEqual([{ kind: 'firm', id: '7' }]);
    expect(one.pageOfWords()).toBeNull();
  });

  it('comes back with words that waited for the way back, and they stay for that page', () => {
    const store = tab();
    vi.stubGlobal('window', { sessionStorage: store });
    keepWords(PAGE, 'রাস্তা', Date.now(), store);
    const one = new PostDraft();
    expect(one.pageOfWords()).toEqual(PAGE);
    one.open(PAGE);
    expect(one.get().words).toBe('রাস্তা');
    expect(store.kept.size).toBe(0);
    keepWords(other, 'x', Date.now() - 31 * 60_000, store);
    expect(new PostDraft().pageOfWords()).toBeNull();
  });
});
