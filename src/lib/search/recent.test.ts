import { describe, expect, it } from 'vitest';
import { addRecent, clearRecent, readRecent, RECENT_KEY, RECENT_MAX, removeRecent, type RecentEntry } from './recent';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    data,
  };
}

const query = (q: string, at = 1): RecentEntry => ({ type: 'query', q, at });
const pick = (href: string, label = 'কাপাসিয়া উপজেলা', at = 1): RecentEntry => ({ type: 'pick', kind: 'place', href, label, at });

describe('recent searches', () => {
  it('keeps the newest first, moves a repeat to the top and keeps at most RECENT_MAX', () => {
    const s = memoryStorage();
    addRecent(s, query('kapasia', 1));
    addRecent(s, pick('/place/gazipur-kapasia', 'Kapasia', 2));
    addRecent(s, query('Kapasia ', 3));
    expect(readRecent(s).map((e) => (e.type === 'query' ? e.q : e.href))).toEqual(['Kapasia ', '/place/gazipur-kapasia']);
    for (let i = 0; i < 20; i++) addRecent(s, query(`q${i}`, 10 + i));
    expect(readRecent(s)).toHaveLength(RECENT_MAX);
    expect(readRecent(s)[0]).toEqual(query('q19', 29));
  });

  it('removes one entry, or all', () => {
    const s = memoryStorage();
    addRecent(s, query('a road'));
    addRecent(s, query('kapasia'));
    expect(removeRecent(s, query('kapasia')).map((e) => (e as { q: string }).q)).toEqual(['a road']);
    expect(clearRecent(s)).toEqual([]);
    expect(s.data.has(RECENT_KEY)).toBe(false);
  });

  it('ignores what it cannot read and links that leave the site', () => {
    expect(readRecent(memoryStorage({ [RECENT_KEY]: 'not json' }))).toEqual([]);
    expect(readRecent(memoryStorage({ [RECENT_KEY]: '{"a":1}' }))).toEqual([]);
    const s = memoryStorage({ [RECENT_KEY]: JSON.stringify([pick('https://evil.example/'), pick('javascript:alert(1)'), pick('/place/x'), { type: 'query', q: '', at: 1 }]) });
    expect(readRecent(s)).toEqual([pick('/place/x')]);
    expect(addRecent(s, pick('//evil.example/x'))).toEqual([pick('/place/x')]);
  });

  it('works without storage, and with storage that throws', () => {
    expect(readRecent(null)).toEqual([]);
    expect(addRecent(null, query('kapasia'))).toEqual([query('kapasia')]);
    const throwing = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    };
    expect(readRecent(throwing)).toEqual([]);
    expect(addRecent(throwing, query('kapasia'))).toEqual([query('kapasia')]);
  });
});
