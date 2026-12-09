import { describe, expect, it } from 'vitest';
import { indicatorRule } from '../i18n/glossary';
import { formatNumber } from '../format';
import {
  bidsResponsiveKnown,
  daysBetween,
  estimateDifference,
  indicatorFacts,
  isDominantFirm,
  isFarFromEstimate,
  isSingleBidder,
  meetsRule,
  sortIndicators,
  THRESHOLDS,
  toNumber,
} from './index';

describe('thresholds', () => {
  it('are the numbers docs/SPEC.md §7 states', () => {
    expect(THRESHOLDS).toEqual({ singleBidderBids: 1, farFromEstimateShare: 0.2, dominantFirmShare: 0.5, dominantFirmMinContracts: 5, unitRateMaxShare: 0.02 });
  });

  it('are the numbers the plain-language rules state, in both languages', () => {
    const pct = THRESHOLDS.farFromEstimateShare * 100;
    expect(indicatorRule('far_from_estimate', 'en')).toContain(`${pct}%`);
    expect(indicatorRule('far_from_estimate', 'bn')).toContain(`${formatNumber(pct, 'bn')}%`);
    expect(indicatorRule('dominant_firm', 'en')).toContain(`at least ${THRESHOLDS.dominantFirmMinContracts} contracts`);
    expect(indicatorRule('dominant_firm', 'bn')).toContain(`কমপক্ষে ${formatNumber(THRESHOLDS.dominantFirmMinContracts, 'bn')}টি চুক্তি`);
    // "more than half" is the 0.5 share.
    expect(THRESHOLDS.dominantFirmShare).toBe(0.5);
    expect(indicatorRule('dominant_firm', 'en')).toContain('more than half');
    expect(indicatorRule('dominant_firm', 'bn')).toContain('অর্ধেকের বেশি');
    expect(indicatorRule('single_bidder', 'en')).toContain(`number is ${THRESHOLDS.singleBidderBids}`);
    expect(indicatorRule('single_bidder', 'bn')).toContain(`সংখ্যাটি ${formatNumber(THRESHOLDS.singleBidderBids, 'bn')}`);
  });
});

describe('rules', () => {
  it('single bidder: exactly one bid; unknown is not one', () => {
    expect(isSingleBidder(1)).toBe(true);
    expect(isSingleBidder(2)).toBe(false);
    expect(isSingleBidder(0)).toBe(false);
    expect(isSingleBidder(null)).toBe(false);
    expect(isSingleBidder(undefined)).toBe(false);
  });

  it('difference from the estimate, as a share of it', () => {
    expect(estimateDifference(100, 78)).toBeCloseTo(-0.22);
    expect(estimateDifference(100, 115)).toBeCloseTo(0.15);
    expect(estimateDifference(0, 10)).toBeNull();
    expect(estimateDifference(null, 10)).toBeNull();
    expect(estimateDifference(100, null)).toBeNull();
  });

  it('far from the estimate: strictly more than 20% either way', () => {
    expect(isFarFromEstimate(100, 79)).toBe(true);
    expect(isFarFromEstimate(100, 121)).toBe(true);
    expect(isFarFromEstimate(100, 80)).toBe(false);
    expect(isFarFromEstimate(100, 120)).toBe(false);
    expect(isFarFromEstimate(1_499_990, 1_167_133.01)).toBe(true);
    expect(isFarFromEstimate(null, 10)).toBe(false);
  });

  it('dominant firm: more than half, with at least 5 contracts', () => {
    expect(isDominantFirm(0.7361, 6)).toBe(true);
    expect(isDominantFirm(0.51, 5)).toBe(true);
    expect(isDominantFirm(0.5, 10)).toBe(false);
    expect(isDominantFirm(0.9, 4)).toBe(false);
    expect(isDominantFirm(null, 9)).toBe(false);
  });

  it('counts calendar days', () => {
    expect(daysBetween('2026-03-02', '2026-12-09')).toBe(282);
    expect(daysBetween('2026-12-09', '2026-12-09')).toBe(0);
    expect(daysBetween('2026-12-10', '2026-12-09')).toBe(-1);
    expect(daysBetween('2026-03-02T00:00:00Z', '2026-03-03')).toBe(1);
    expect(daysBetween('nonsense', '2026-03-03')).toBeNull();
  });

  it('reads numbers from JSON values and numeric strings only', () => {
    expect(toNumber(5)).toBe(5);
    expect(toNumber('6279295.770')).toBeCloseTo(6279295.77);
    expect(toNumber('')).toBeNull();
    expect(toNumber('n/a')).toBeNull();
    expect(toNumber(null)).toBeNull();
    expect(toNumber(Number.NaN)).toBeNull();
  });
});

describe('indicatorFacts', () => {
  const today = '2026-12-09';

  it('reads the detail the build writes (real rows from pub.indicator)', () => {
    expect(indicatorFacts('single_bidder', { threshold: 1, bids_received: 1, documents_sold: 1, bids_responsive: 0 }, today)).toEqual({
      code: 'single_bidder',
      bidsReceived: 1,
      bidsResponsive: null,
      documentsSold: 1,
    });
    expect(
      indicatorFacts('overdue', { due: '2026-03-02', stage: 'under_way', days_past: 280, status_end: '2026-01-29', status_source: 'ecms', planned_completion: '2026-03-02' }, today),
    ).toEqual({ code: 'overdue', due: '2026-03-02', daysPast: 282, plannedCompletion: '2026-03-02', statusEnd: '2026-01-29', statusSource: 'ecms' });
    const far = indicatorFacts('far_from_estimate', { threshold: 0.2, contract_taka: 1167133.01, estimate_taka: 1499990.0, difference_share: -0.2219 }, today);
    expect(far).toEqual({ code: 'far_from_estimate', contractTaka: 1167133.01, estimateTaka: 1499990, difference: -0.2219 });
    const dom = indicatorFacts(
      'dominant_firm',
      {
        firm_id: 2849263305977858,
        firm_taka: 13197020.829,
        office_id: 2829321909128776,
        firm_share: 0.7361,
        fiscal_year: '2022-23',
        office_taka: 17928204.179,
        firm_contracts: 2,
        threshold_share: 0.5,
        office_contracts: 6,
        threshold_contracts: 5,
      },
      today,
    );
    expect(dom).toMatchObject({ code: 'dominant_firm', fiscalYear: '2022-23', firmShare: 0.7361, officeContracts: 6, firmContracts: 2, firmId: '2849263305977858' });
    for (const facts of [far, dom]) expect(meetsRule(facts!)).toBe(true);
  });

  it('works the difference out when the build did not write it', () => {
    expect(indicatorFacts('far_from_estimate', { contract_taka: '130', estimate_taka: '100' }, today)).toMatchObject({ difference: 0.3 });
  });

  it('gives null rather than a sentence with a gap', () => {
    expect(indicatorFacts('single_bidder', {}, today)).toBeNull();
    expect(indicatorFacts('overdue', { days_past: 3 }, today)).toBeNull();
    expect(indicatorFacts('far_from_estimate', { contract_taka: 1 }, today)).toBeNull();
    expect(indicatorFacts('dominant_firm', { firm_share: 0.6, office_contracts: 7 }, today)).toBeNull();
  });

  it('does not call a work overdue before its due date', () => {
    expect(indicatorFacts('overdue', { due: '2026-12-20', days_past: 1 }, today)).toBeNull();
    expect(meetsRule({ code: 'overdue', due: today, daysPast: 0, plannedCompletion: null, statusEnd: null, statusSource: null })).toBe(false);
  });

  it('lists the work’s own facts before the office’s pattern', () => {
    const list = sortIndicators([{ code: 'dominant_firm' as const }, { code: 'single_bidder' as const }, { code: 'overdue' as const }]);
    expect(list.map((i) => i.code)).toEqual(['overdue', 'single_bidder', 'dominant_firm']);
  });
});

// Review round 3: e-GP printed 0 "responsive" on every LTM contract of 2012-2020.
describe('bidsResponsiveKnown', () => {
  it('reads a 0 beside bids received and a signed contract as unknown', () => {
    expect(bidsResponsiveKnown(214, 0, true)).toBeNull();
    expect(bidsResponsiveKnown(1, 0, true)).toBeNull();
  });
  it('keeps a real count, and a 0 where no contract was signed', () => {
    expect(bidsResponsiveKnown(214, 12, true)).toBe(12);
    expect(bidsResponsiveKnown(5, 0, false)).toBe(0);
    expect(bidsResponsiveKnown(0, 0, true)).toBe(0);
    expect(bidsResponsiveKnown(5, null, true)).toBeNull();
  });
});
