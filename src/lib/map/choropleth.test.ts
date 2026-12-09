import { describe, expect, it } from 'vitest';
import { contrast, TOKENS } from '../design/tokens';
import { buildScale, fromOklab, NO_DATA, rampColors, rampOf, toOklab } from './choropleth';

describe('buildScale', () => {
  it('splits positive values into four equal-count classes, never on the lightest step', () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1);
    const { classes, noData } = buildScale(values);
    expect(noData).toBe(false);
    expect(classes.map((c) => [c.lo, c.hi])).toEqual([
      [1, 25],
      [26, 50],
      [51, 75],
      [76, 100],
    ]);
    expect(classes.map((c) => c.ramp)).toEqual([1, 2, 3, 4]);
  });

  it('gives zero a class of its own, in the lightest step', () => {
    const values = [0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8];
    const { classes } = buildScale(values);
    expect(classes[0]).toEqual({ lo: 0, hi: 0, ramp: 0 });
    expect(classes.slice(1).map((c) => c.ramp)).toEqual([1, 2, 3, 4]);
    expect(classes.slice(1).map((c) => [c.lo, c.hi])).toEqual([
      [1, 2],
      [3, 4],
      [5, 6],
      [7, 8],
    ]);
  });

  it('never splits equal values between two classes', () => {
    const { classes } = buildScale([1, 1, 1, 1, 1, 1, 1, 2, 3, 50]);
    for (let i = 1; i < classes.length; i++) expect(classes[i].lo).toBeGreaterThan(classes[i - 1].hi);
    expect(classes[0]).toMatchObject({ lo: 1, hi: 1 });
    // Every value falls in a class, the largest in the darkest one used.
    expect(rampOf({ classes, noData: false }, 50)).toBe(classes[classes.length - 1].ramp);
  });

  it('spreads fewer classes over the steps above the lightest', () => {
    expect(buildScale([0, 5]).classes.map((c) => c.ramp)).toEqual([0, 4]);
    expect(buildScale([3, 3, 3]).classes).toEqual([{ lo: 3, hi: 3, ramp: 4 }]);
    expect(buildScale([1, 2, 3]).classes.map((c) => c.ramp)).toEqual([1, 3, 4]);
  });

  it('says when some places have no value, and has no classes when none has one', () => {
    expect(buildScale([null, 4, null, 8]).noData).toBe(true);
    expect(buildScale([null, null])).toEqual({ classes: [], noData: true });
    expect(buildScale([])).toEqual({ classes: [], noData: false });
  });
});

describe('rampOf', () => {
  const scale = buildScale([0, 1, 2, 3, 4, 5, 6, 7, 8]);

  it('puts a value in the class that holds it', () => {
    expect(rampOf(scale, 0)).toBe(0);
    expect(rampOf(scale, 8)).toBe(4);
    for (const c of scale.classes) {
      expect(rampOf(scale, c.lo)).toBe(c.ramp);
      expect(rampOf(scale, c.hi)).toBe(c.ramp);
    }
  });

  it('has no step for a missing value', () => {
    expect(rampOf(scale, null)).toBe(NO_DATA);
    expect(rampOf(scale, Number.NaN)).toBe(NO_DATA);
    expect(rampOf({ classes: [], noData: true }, 5)).toBe(NO_DATA);
  });
});

describe('rampColors', () => {
  it('runs from --surface-2 to --accent in both themes', () => {
    for (const theme of ['light', 'dark'] as const) {
      const ramp = rampColors(theme);
      expect(ramp).toHaveLength(5);
      expect(ramp[0]).toBe(TOKENS[theme]['surface-2']);
      expect(ramp[4]).toBe(TOKENS[theme].accent);
    }
  });

  it('steps evenly in lightness, away from the paper', () => {
    for (const theme of ['light', 'dark'] as const) {
      const lightness = rampColors(theme).map((c) => toOklab(c)[0]);
      const steps = lightness.slice(1).map((l, i) => l - lightness[i]);
      const direction = Math.sign(steps[0]);
      for (const step of steps) {
        expect(Math.sign(step)).toBe(direction);
        expect(Math.abs(step)).toBeCloseTo(Math.abs(steps[0]), 1);
      }
    }
  });

  it('round-trips through OKLab', () => {
    for (const hex of ['#0a6b4f', '#f2f0ea', '#4fd1a5', '#1b2621']) expect(fromOklab(toOklab(hex))).toBe(hex);
  });

  it('keeps the darkest step apart from the lightest (a control-level 3:1)', () => {
    for (const theme of ['light', 'dark'] as const) {
      const ramp = rampColors(theme);
      expect(contrast(ramp[0], ramp[4])).toBeGreaterThanOrEqual(3);
    }
  });
});
