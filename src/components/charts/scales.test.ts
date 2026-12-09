import { describe, expect, it } from 'vitest';
import { contrast, mix, TOKENS } from '@/lib/design/tokens';
import { barShare, classOf, classRanges, fyShort, fyStartYear, labelTier, PRECISION_SHARES, quantileBreaks, RAMP_SHARES, rampShare, yearSeries } from './scales';

describe('fiscal years', () => {
  it('reads the data’s keys and nothing else', () => {
    expect(fyStartYear('2018-19')).toBe(2018);
    expect(fyStartYear('1999-00')).toBe(1999);
    expect(fyStartYear('2018-20')).toBeNull();
    expect(fyStartYear('unknown')).toBeNull();
  });

  it('labels a column short, in the language’s digits', () => {
    expect(fyShort('2018-19', 'bn')).toBe('১৮-১৯');
    expect(fyShort('2018-19', 'en')).toBe('18-19');
    expect(fyShort('1999-00', 'en')).toBe('99-00');
  });
});

describe('yearSeries', () => {
  const rows = [
    { key: '1996-97', n: 1, taka: 5 },
    { key: '2019-20', n: 3, taka: 300 },
    { key: '2021-22', n: 2, taka: 0 },
    { key: '2026-27', n: 1, taka: 50 },
    { key: '2027-28', n: 4, taka: 40 },
    { key: '2078-79', n: 1, taka: 1 },
    { key: 'unknown', n: 7, taka: 0 },
  ];

  it('starts with the first year that has a work and ends with the current one, gaps as zeros', () => {
    const s = yearSeries(rows, { current: '2026-27', span: 15 });
    expect(s.bars.map((b) => b.key)).toEqual(['2019-20', '2020-21', '2021-22', '2022-23', '2023-24', '2024-25', '2025-26', '2026-27']);
    expect(s.bars.find((b) => b.key === '2020-21')).toMatchObject({ n: 0, taka: 0 });
    expect(s.bars.map((b) => b.partial)).toEqual([false, false, false, false, false, false, false, true]);
  });

  it('counts what it leaves out: earlier years, later years, no year', () => {
    const s = yearSeries(rows, { current: '2026-27', span: 15 });
    expect(s.before).toEqual({ n: 1, taka: 5 });
    expect(s.after).toEqual({ n: 5, taka: 41 });
    expect(s.unknown).toEqual({ n: 7, taka: 0 });
    const shown = s.bars.reduce((a, b) => a + b.n, 0);
    expect(shown + s.before.n + s.after.n + s.unknown.n).toBe(rows.reduce((a, r) => a + r.n, 0));
  });

  it('keeps at most `span` years', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ key: `${1997 + i}-${String((1998 + i) % 100).padStart(2, '0')}`, n: 1, taka: 1 }));
    const s = yearSeries(many, { current: '2026-27', span: 15 });
    expect(s.bars).toHaveLength(15);
    expect(s.bars[0].key).toBe('2012-13');
    expect(s.before.n).toBe(15);
  });

  it('has no bars when nothing falls inside the window', () => {
    const s = yearSeries([{ key: '2001-02', n: 2, taka: 9 }], { current: '2026-27', span: 10 });
    expect(s.bars).toEqual([]);
    expect(s.before.n).toBe(2);
  });

  it('runs on to the current year even when the works stopped', () => {
    const s = yearSeries([{ key: '2022-23', n: 2, taka: 9 }], { current: '2026-27' });
    expect(s.bars.map((b) => b.n)).toEqual([2, 0, 0, 0, 0]);
  });
});

describe('labelTier', () => {
  it('always labels the current year and keeps the labels evenly spaced back from it', () => {
    const tiers = Array.from({ length: 15 }, (_, i) => labelTier(i, 15));
    expect(tiers[14]).toBe('always');
    const always = tiers.flatMap((t, i) => (t === 'always' ? [i] : []));
    expect(always).toEqual([2, 6, 10, 14]);
    // On a wider screen: every other year, the phone's labels among them.
    expect(tiers.flatMap((t, i) => (t !== 'never' ? [i] : []))).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
  });

  it('labels every column when there are few', () => {
    expect(Array.from({ length: 5 }, (_, i) => labelTier(i, 5))).toEqual(['always', 'always', 'always', 'always', 'always']);
  });
});

describe('choropleth classes', () => {
  it('splits the positive values into up to five quantile classes', () => {
    const values = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const breaks = quantileBreaks(values);
    expect(breaks).toEqual([3, 5, 7, 9]);
    expect(values.map((v) => classOf(v, breaks))).toEqual([0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });

  it('uses fewer classes when there are few distinct values', () => {
    expect(quantileBreaks([5, 5, 5])).toEqual([]);
    expect(quantileBreaks([1, 100])).toEqual([100]);
    expect(quantileBreaks([])).toEqual([]);
  });

  it('gives the range of each class for the legend', () => {
    const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const breaks = quantileBreaks(values);
    expect(classRanges(values, breaks)).toEqual([
      { min: 1, max: 2 },
      { min: 3, max: 4 },
      { min: 5, max: 6 },
      { min: 7, max: 8 },
      { min: 9, max: 10 },
    ]);
  });

  it('spreads few classes over the whole ramp, darkest last', () => {
    expect([0, 1].map((c) => rampShare(c, 2))).toEqual([RAMP_SHARES[0], 100]);
    expect([0, 1, 2, 3, 4].map((c) => rampShare(c, 5))).toEqual([...RAMP_SHARES]);
    expect(rampShare(0, 1)).toBe(100);
  });
});

describe('barShare', () => {
  it('draws a sliver for a small value and nothing for none', () => {
    expect(barShare(1, 1000)).toBe(0.015);
    expect(barShare(0, 1000)).toBe(0);
    expect(barShare(null, 1000)).toBe(0);
    expect(barShare(500, 1000)).toBe(0.5);
    expect(barShare(5, 0)).toBe(0);
  });
});

describe('ramp inks', () => {
  // The dataviz ordinal check: the lightest step still stands 2:1 off the page, in both themes.
  for (const theme of ['light', 'dark'] as const) {
    const t = TOKENS[theme];
    it(`the lightest choropleth and precision steps clear 2:1 on the ${theme} page`, () => {
      expect(contrast(mix(t.accent, t['surface-2'], RAMP_SHARES[0] / 100), t.bg)).toBeGreaterThanOrEqual(2);
      const lightest = Math.min(...Object.values(PRECISION_SHARES));
      expect(contrast(mix(t.river, t['surface-2'], lightest / 100), t.bg)).toBeGreaterThanOrEqual(2);
    });
  }

  it('steps darken in order', () => {
    expect([...RAMP_SHARES]).toEqual([...RAMP_SHARES].sort((a, b) => a - b));
    const p = [1, 2, 3, 4, 5].map((k) => PRECISION_SHARES[k as keyof typeof PRECISION_SHARES]);
    expect(p).toEqual([...p].sort((a, b) => b - a));
  });
});
