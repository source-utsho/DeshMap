import { describe, expect, it } from 'vitest';
import { estimateAlt, indexTerm, LEAD_MAX, lexemeStats, NO_STATS, planWorks, quoteAlt, termToTsQuery, toTsQuery, tooShortPrefix, type Term } from './tsquery';

// Statistics shaped like pub.work.search on 9 Dec 2026: 1.29 million rows, the floor (least common
// listed word) 0.28%; "road" in 26% of rows, "kapasia" not listed (rare).
const ROWS = 1_286_809;
const stats = lexemeStats(
  ROWS,
  ['bridge', 'chattogram', 'construction', 'culvert', 'lged', 'of', 'road', 'roads', 'roadside', 'school', 'building', 'সড়কের'],
  [0.033, 0.041, 0.22, 0.037, 0.0038, 0.9, 0.263, 0.01, 0.004, 0.13, 0.25, 0.2, /* floor */ 0.0028, 0.9, 0],
);

const whole = (lexeme: string) => ({ lexeme, prefix: false });
const prefix = (lexeme: string) => ({ lexeme, prefix: true });

describe('quoting', () => {
  it('quotes every lexeme, so nothing typed is read as an operator', () => {
    expect(quoteAlt(whole('road'))).toBe("'road'");
    expect(quoteAlt(prefix('kapa'))).toBe("'kapa':*");
    expect(quoteAlt(whole("a'b|c&d!"))).toBe("'a b|c&d!'");
    expect(quoteAlt(whole('x\\\\y'))).toBe("'x y'");
    expect(quoteAlt(whole("'''"))).toBeNull();
    expect(quoteAlt(whole(':*'))).toBeNull();
  });

  it('ORs the spellings of a term and ANDs the terms', () => {
    const terms: Term[] = [{ alts: [whole('kapasia'), prefix('কাপাসিয়া'), whole('kapasia')] }, { alts: [prefix('roa')] }];
    expect(termToTsQuery(terms[0])).toBe("('kapasia' | 'কাপাসিয়া':*)");
    expect(toTsQuery(terms)).toBe("('kapasia' | 'কাপাসিয়া':*) & 'roa':*");
    expect(toTsQuery([{ alts: [whole('!!')] }])).toBeNull();
  });
});

describe('costing', () => {
  it('reads whole words from the statistics, and unlisted words as rare', () => {
    expect(estimateAlt(whole('road'), stats)).toBeCloseTo(0.263 * ROWS);
    expect(estimateAlt(whole('kapasia'), stats)).toBeCloseTo((0.0028 / 2) * ROWS);
  });

  it('costs a prefix by its listed completions plus a tail that shrinks as the prefix grows', () => {
    expect(estimateAlt(prefix('roa'), stats)).toBeGreaterThan(0.27 * ROWS);
    // "lged" begins thousands of package numbers: its unlisted tail is large.
    expect(estimateAlt(prefix('lged'), stats)).toBeGreaterThan(20_000);
    expect(estimateAlt(prefix('kapasia'), stats)).toBeLessThan(10_000);
    // Too short to say anything.
    expect(estimateAlt(prefix('ro'), stats)).toBe(ROWS);
    expect(tooShortPrefix('ro')).toBe(true);
    expect(tooShortPrefix('কা')).toBe(true);
    expect(tooShortPrefix('কাপা')).toBe(false);
  });

  it('gives GIN the common completions of a dear prefix instead of the prefix', () => {
    expect(indexTerm({ alts: [prefix('roa')] }, stats)).toEqual({ alts: [whole('road'), whole('roads'), whole('roadside')] });
    expect(indexTerm({ alts: [prefix('kapasia'), whole('কাপাসিয়া')] }, stats)).toEqual({ alts: [prefix('kapasia'), whole('কাপাসিয়া')] });
    expect(indexTerm({ alts: [prefix('ro')] }, stats)).toBeNull();
  });
});

describe('planWorks', () => {
  it('leads with a rare word and lets GIN skip through the common ones', () => {
    const plan = planWorks([{ alts: [whole('kapasia')] }, { alts: [prefix('roa')] }], stats);
    expect(plan.mode).toBe('index');
    if (plan.mode !== 'index') return;
    expect(plan.index).toBe("'kapasia' & ('road' | 'roads' | 'roadside')");
    expect(plan.full).toBe("'kapasia' & 'roa':*");
    expect(plan.lead).toBeLessThan(LEAD_MAX);
  });

  it('walks when every word is common', () => {
    expect(planWorks([{ alts: [whole('road')] }], stats).mode).toBe('walk');
    expect(planWorks([{ alts: [whole('school')] }, { alts: [whole('building')] }], stats).mode).toBe('walk');
    expect(planWorks([{ alts: [prefix('ro')] }], stats).mode).toBe('walk');
  });

  it('uses the index for common words that seldom meet', () => {
    const plan = planWorks([{ alts: [whole('chattogram')] }, { alts: [whole('bridge'), whole('culvert')] }], stats);
    expect(plan.mode).toBe('index');
  });

  it('has nothing to do without a usable word', () => {
    expect(planWorks([], stats)).toEqual({ mode: 'none' });
    expect(planWorks([{ alts: [whole("'")] }], stats)).toEqual({ mode: 'none' });
  });

  it('leads with the index when there are no statistics', () => {
    expect(planWorks([{ alts: [whole('road')] }], NO_STATS).mode).toBe('index');
  });
});

describe('lexemeStats', () => {
  it('lists completions most frequent first and reads the floor after the per-word frequencies', () => {
    expect(stats.completions('road').map((c) => c.lexeme)).toEqual(['road', 'roads', 'roadside']);
    expect(stats.floor).toBe(0.0028);
    expect(stats.freq('road')).toBe(0.263);
    expect(stats.freq('nothing')).toBeUndefined();
  });
});
