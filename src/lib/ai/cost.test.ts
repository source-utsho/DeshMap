import { describe, expect, it } from 'vitest';
import { costUsd, DEFAULT_MODEL, priceOf, roughTokens } from './cost';

describe('costUsd', () => {
  it('prices a call of the default model from its tokens', () => {
    expect(DEFAULT_MODEL).toBe('claude-haiku-5-5');
    // 3,000 in at $0.10/M + 900 out at $0.50/M = $0.00075
    expect(costUsd('claude-haiku-5-5', { input: 3000, output: 900 })).toBeCloseTo(0.00075, 6);
  });
  it('charges cache reads at a tenth and cache writes at 1.25 times the input price', () => {
    expect(costUsd('claude-haiku-5-5', { input: 0, output: 0, cacheRead: 50_000 })).toBeCloseTo(0.0005, 6);
    expect(costUsd('claude-haiku-5-5', { input: 0, output: 0, cacheWrite: 50_000 })).toBeCloseTo(0.00625, 6);
  });
  it('halves a batch and uses the long-prompt rate card over 100K tokens', () => {
    expect(costUsd('claude-haiku-5-5', { input: 3000, output: 900 }, { batch: true })).toBeCloseTo(0.000375, 6);
    expect(costUsd('claude-haiku-5-5', { input: 200_000, output: 0 })).toBeCloseTo(0.1, 6);
  });
  it('rounds up to the micro-dollar, never down to free', () => {
    expect(costUsd('claude-haiku-5-5', { input: 1, output: 0 })).toBe(0.000001);
  });
  it('refuses a model it has no price for, so the cap can always be kept', () => {
    expect(() => priceOf('claude-unknown-1')).toThrow(/No price/);
    expect(priceOf('claude-opus-5-5').output).toBe(20);
  });
});

describe('roughTokens', () => {
  it('counts Bangla as denser in tokens than English', () => {
    expect(roughTokens('road road road road')).toBeLessThan(roughTokens('রাস্তা রাস্তা রাস্তা রাস্তা'));
    expect(roughTokens('')).toBe(0);
  });
});
