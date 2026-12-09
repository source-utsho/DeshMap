import { describe, expect, it } from 'vitest';
import { buildScale } from './choropleth';
import { legendEnds, legendRanges, legendValue } from './legend';

describe('legend labels', () => {
  it('writes counts in the language’s digits, compact past a thousand', () => {
    expect(legendValue('works', 42, 'bn')).toBe('৪২');
    expect(legendValue('works', 42, 'en')).toBe('42');
    expect(legendValue('works', 12_345, 'bn')).toBe('১২.৩ হাজার');
    // English as on the chips: "2.5 thousand … 10.1 thousand" wrapped onto three lines (review round 2)
    expect(legendValue('works', 10_100, 'en')).toBe('10.1k');
  });

  it('writes taka in lakh and crore, per person too', () => {
    expect(legendValue('taka', 23_000_000, 'bn')).toBe('৳ ২.৩ কোটি');
    expect(legendValue('per_person', 1_250, 'en')).toBe('Tk 1.3 thousand');
  });

  it('gives the two ends of the scale and each class as a range', () => {
    const scale = buildScale([0, 0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(legendEnds(scale, 'works', 'bn')).toEqual({ low: '০', high: '৮' });
    expect(legendRanges(scale, 'works', 'en')).toEqual([
      { ramp: 0, text: '0' },
      { ramp: 1, text: '1–2' },
      { ramp: 2, text: '3–4' },
      { ramp: 3, text: '5–6' },
      { ramp: 4, text: '7–8' },
    ]);
    expect(legendEnds({ classes: [], noData: true }, 'taka', 'bn')).toBeNull();
  });
});
