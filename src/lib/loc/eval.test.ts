import { describe, expect, it } from 'vitest';
import { backtestRecords, judge, median, recordRefusal, score, wilsonLower } from './eval';

describe('wilsonLower', () => {
  it('is below the observed share and tightens with more cases', () => {
    expect(wilsonLower(97, 100)).toBeLessThan(0.97);
    expect(wilsonLower(970, 1000)).toBeGreaterThan(wilsonLower(97, 100));
  });
  it('matches the known value for 300 of 300', () => {
    expect(wilsonLower(300, 300)).toBeCloseTo(0.98735, 4);
  });
  it('is 0 with nothing measured', () => {
    expect(wilsonLower(0, 0)).toBe(0);
  });
});

describe('score', () => {
  it('counts hits within the distance and ignores unplaced cases', () => {
    const s = score([{ errorM: 10 }, { errorM: 149 }, { errorM: 151 }, { errorM: 900 }, { errorM: null }], 150);
    expect(s.n).toBe(4);
    expect(s.hits).toBe(2);
    expect(s.precision).toBe(0.5);
    expect(s.apart500).toBe(0.25);
    expect(s.medianErrM).toBe(150);
  });
  it('median of an odd list', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([])).toBeNull();
  });
});

describe('judge', () => {
  const bar = { within_m: 150, precision: 0.97, wilson_lo: 0.95, n_min: 300, disagreement_max: 0.05 };
  it('passes only when every part is met', () => {
    const good = score(Array.from({ length: 400 }, (_, i) => ({ errorM: i < 396 ? 20 : 2000 })));
    expect(judge(good, bar, 0.01).passed).toBe(true);
  });
  it('fails on too few cases even at 100%', () => {
    const few = score(Array.from({ length: 120 }, () => ({ errorM: 5 })));
    const v = judge(few, bar, 0);
    expect(v.passed).toBe(false);
    expect(v.reasons[0]).toMatch(/fewer than 300/);
  });
  it('fails on the Wilson bound when the share alone would pass', () => {
    const edge = score(Array.from({ length: 300 }, (_, i) => ({ errorM: i < 291 ? 5 : 5000 })));
    expect(edge.precision).toBe(0.97);
    expect(judge(edge, bar, 0).reasons.some((r) => r.startsWith('Wilson'))).toBe(true);
  });
  it('fails on disagreement', () => {
    const s = score(Array.from({ length: 400 }, () => ({ errorM: 5 })));
    expect(judge(s, bar, 0.2).passed).toBe(false);
  });
});

describe('recordRefusal', () => {
  it('lets the live tables be recorded', () => {
    expect(recordRefusal(true, 'bld', 'app')).toBeNull();
  });
  it('refuses a dry run copy of the build tables, gold or not', () => {
    expect(recordRefusal(true, 'k2_bld', 'app')).toMatch(/LOC_BLD_SCHEMA/);
    expect(recordRefusal(true, 'k2_bld', 'k2_app')).toMatch(/LOC_BLD_SCHEMA/);
  });
  it('refuses a copy of the gold set', () => {
    expect(recordRefusal(true, 'bld', 'k2_app')).toMatch(/LOC_GOLD_SCHEMA/);
  });
  it('never refuses a print-only run', () => {
    expect(recordRefusal(false, 'k2_bld', 'k2_app')).toBeNull();
  });
});

describe('backtestRecords', () => {
  it('records only over a gate whose bar is the typed-pin back-test', () => {
    expect(backtestRecords('typed_pin_backtest')).toBe(true);
  });
  it('never records over a hand-read bar (gazetteer_a since migration 306) or a missing one', () => {
    expect(backtestRecords('hand_read_100')).toBe(false);
    expect(backtestRecords(undefined)).toBe(false);
  });
});
