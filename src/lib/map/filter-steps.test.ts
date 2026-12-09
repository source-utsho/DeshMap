import { describe, expect, it } from 'vitest';
import { fiscalYearSteps, fyFromPositions, fyPositions, valueFromPositions, valuePositions, VALUE_STEPS } from './filter-steps';

describe('fiscal year slider', () => {
  const steps = fiscalYearSteps(new Date('2026-12-09T12:00:00+06:00'));

  it('runs from 2012-13 to the current fiscal year', () => {
    expect(steps[0]).toBe('2012-13');
    expect(steps[steps.length - 1]).toBe('2026-27');
    expect(fiscalYearSteps(new Date('2027-07-01T00:30:00+06:00')).at(-1)).toBe('2027-28');
  });

  it('reads and writes the URL filter; both ends mean every year', () => {
    expect(fyPositions({}, steps)).toEqual([0, steps.length - 1]);
    expect(fyFromPositions([0, steps.length - 1], steps)).toEqual({});
    const range = fyFromPositions([11, 13], steps);
    expect(range).toEqual({ fyFrom: '2023-24', fyTo: '2025-26' });
    expect(fyPositions(range, steps)).toEqual([11, 13]);
    // One year.
    expect(fyFromPositions([14, 14], steps)).toEqual({ fyFrom: '2026-27', fyTo: '2026-27' });
  });

  it('puts a year outside the slider at the nearest end', () => {
    expect(fyPositions({ fyFrom: '2001-02', fyTo: '2078-79' }, steps)).toEqual([0, steps.length - 1]);
  });
});

describe('value slider', () => {
  it('has no limit at either end', () => {
    expect(valuePositions({})).toEqual([0, VALUE_STEPS.length - 1]);
    expect(valueFromPositions([0, VALUE_STEPS.length - 1])).toEqual({});
  });

  it('writes lakh and crore steps and reads them back', () => {
    const f = valueFromPositions([3, 6]);
    expect(f).toEqual({ minTaka: 1_000_000, maxTaka: 50_000_000 });
    expect(valuePositions(f)).toEqual([3, 6]);
  });

  it('reads a hand-written amount to the steps around it', () => {
    expect(valuePositions({ minTaka: 700_000, maxTaka: 3_000_000 })).toEqual([2, 4]);
    expect(valuePositions({ maxTaka: 1e12 })).toEqual([0, VALUE_STEPS.length - 1]);
  });
});
