// The words of a post, while its page is left (docs/specs/network-3-posts, C5, C6).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetReader } from './forget-reader';
import { forgetWords, keepWords, keptPage, takeWords, type KeptWords } from './kept-words';
import type { PostPage } from './types';

const PAGE: PostPage = { kind: 'place', id: 'U-166', name: 'কাপাসিয়া উপজেলা' };
const OTHER: PostPage = { kind: 'firm', id: '7', name: 'ABC Traders' };
const TRIED = { post: '{"page":{"kind":"place","id":"U-166"},"body":"রাস্তার\\nকাজ"}', key: 'AbCdEfGhIjKlMnOpQrStUv' };
const NOW = Date.UTC(2026, 11, 25, 8, 20, 30);
const MINUTE = 60_000;

/** What a browser keeps for one tab. */
const tab = () => {
  const kept = new Map<string, string>();
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), kept };
};
let store: ReturnType<typeof tab>;
const keep = (what: Partial<KeptWords> = {}) => keepWords({ page: PAGE, words: 'রাস্তার\nকাজ', ...what }, NOW, store);
const words = (page: PostPage, by = 'Alo', now = NOW) => takeWords(page, by, now, store)?.words ?? null;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  store = tab();
});
afterEach(() => vi.useRealTimers());

it('come back once, on their page, with the key of their last try, within half an hour', () => {
  keep({ by: 'Alo', tried: TRIED });
  expect(keptPage(NOW, store)).toEqual(PAGE);
  expect(takeWords(PAGE, 'Alo', NOW + 30 * MINUTE, store)).toEqual({ page: PAGE, words: 'রাস্তার\nকাজ', by: 'Alo', tried: TRIED });
  expect(store.kept.size).toBe(0);
  expect(words(PAGE)).toBeNull();
});

it('wait for their page when another one is opened first', () => {
  keep();
  expect(words(OTHER)).toBeNull();
  expect(words({ ...PAGE, kind: 'office' })).toBeNull();
  expect(words(PAGE)).toBe('রাস্তার\nকাজ');
});

it('are never another member’s, and then they are gone; without a name they are for whoever signs in', () => {
  keep({ by: 'Alo' });
  expect(words(PAGE, 'Badal')).toBeNull();
  expect(words(PAGE, 'Alo')).toBeNull();
  keep();
  expect(words(PAGE, 'Badal')).toBe('রাস্তার\nকাজ');
});

it('go when their time is over, and when they are not ours', () => {
  keep();
  expect(keptPage(NOW + 31 * MINUTE, store)).toBeNull();
  expect(words(OTHER, 'Alo', NOW + 31 * MINUTE)).toBeNull();
  expect(store.kept.size).toBe(0);
  for (const odd of ['{', '7', 'null', '{"page":"place:U-166","at":1}', `{"page":{"kind":"place","id":"U-166"},"words":"x","at":${NOW}}`, `{"page":{"kind":"x","id":"1","name":"x"},"words":"x","at":${NOW}}`]) {
    store.setItem('deshmap.words', odd);
    expect(keptPage(NOW, store)).toBeNull();
    expect(words(PAGE)).toBeNull();
    expect(store.kept.size).toBe(0);
  }
  // A key that cannot be read is no key: the words are still theirs.
  store.setItem('deshmap.words', JSON.stringify({ page: PAGE, words: 'x', tried: { key: 7 }, at: NOW }));
  expect(takeWords(PAGE, 'Alo', NOW, store)).toEqual({ page: PAGE, words: 'x', by: undefined, tried: undefined });
});

it('are forgotten when they are posted, and newer ones are not', () => {
  keep({ words: 'newer' });
  forgetWords('older', store);
  expect(store.kept.size).toBe(1);
  forgetWords('newer', store);
  expect(store.kept.size).toBe(0);
  keep();
  forgetReader(store); // signed out
  expect(store.kept.size).toBe(0);
});

describe('nothing', () => {
  it('is kept of nothing', () => {
    keep({ words: ' \n' });
    expect(store.kept.size).toBe(0);
  });

  it('is kept but the page, the words, whose they are and the try; of photos only that there were some', () => {
    const more = { page: { ...PAGE, position: [90.4, 23.8] } as PostPage, by: 'Alo', tried: { ...TRIED, photos: '[["id",null]]' } };
    const waits = () => JSON.parse([...store.kept.values()][0]!) as object;
    keep({ ...more, photos: [{ position: { lat: 23.8 } }] } as unknown as Partial<KeptWords>);
    expect(waits()).toEqual({ page: PAGE, words: 'রাস্তার\nকাজ', by: 'Alo', tried: TRIED, at: NOW });
    keep({ ...more, photos: true });
    expect(waits()).toEqual({ page: PAGE, words: 'রাস্তার\nকাজ', by: 'Alo', photos: true, tried: TRIED, at: NOW });
    expect(takeWords(PAGE, 'Alo', NOW, store)).toMatchObject({ photos: true });
    keep({ ...more, photos: false });
    expect(waits()).not.toHaveProperty('photos');
  });

  it('is lost where a browser has no storage', () => {
    const no = () => {
      throw new Error('no');
    };
    const refusing = { getItem: no, setItem: no, removeItem: no };
    expect(() => keepWords({ page: PAGE, words: 'x' }, NOW, refusing)).not.toThrow();
    expect(() => forgetWords(undefined, refusing)).not.toThrow();
    expect(() => forgetReader(refusing)).not.toThrow();
    expect(() => forgetWords('x', refusing)).not.toThrow();
    expect(takeWords(PAGE, 'Alo', NOW, refusing)).toBeNull();
    expect(takeWords(PAGE, 'Alo', NOW, null)).toBeNull();
  });
});
