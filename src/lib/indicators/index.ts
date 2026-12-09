// Indicators (docs/SPEC.md §7): neutral facts read from published data, never findings. This file is
// the one place the app keeps their thresholds and rules. The nightly build computes
// `pub.indicator` with the same numbers (`etl.threshold` in etl/build/00_rules.sql);
// thresholds.int.test.ts fails when the two drift apart, and index.test.ts checks that the
// glossary's plain-language rules (src/lib/i18n/glossary.ts) state these very numbers.
//
// Isomorphic and pure: the work page, the share card and the tests all use it.

import type { IndicatorCode } from '../i18n/glossary';

export const THRESHOLDS = {
  /** `single_bidder`: the award page says this many bids were received. */
  singleBidderBids: 1,
  /** `far_from_estimate`: |contract − estimate| is more than this share of the estimate. */
  farFromEstimateShare: 0.2,
  /** `dominant_firm`: one firm holds more than this share of an office's contract value in a fiscal year … */
  dominantFirmShare: 0.5,
  /** … and the office signed at least this many contracts that year. */
  dominantFirmMinContracts: 5,
  /** A contract below this share of its estimate is a unit price, not a package total. */
  unitRateMaxShare: 0.02,
} as const;

/** The names of the same thresholds in `etl.threshold(name)`. */
export const ETL_THRESHOLD_NAMES: Record<keyof typeof THRESHOLDS, string> = {
  singleBidderBids: 'single_bidder_bids',
  farFromEstimateShare: 'far_from_estimate_share',
  dominantFirmShare: 'dominant_firm_share',
  dominantFirmMinContracts: 'dominant_firm_min_contracts',
  unitRateMaxShare: 'unit_rate_max_share',
};

const finite = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

/** A number from a JSON value or a numeric string ("6279295.770"); null for anything else. */
export function toNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** One bid received. An unknown count (null) is not one bid. */
export function isSingleBidder(bidsReceived: number | null | undefined): boolean {
  return finite(bidsReceived) && bidsReceived === THRESHOLDS.singleBidderBids;
}

/**
 * How far the contract is from the plan's estimate, as a share of the estimate: −0.22 = 22% less,
 * 0.15 = 15% more. Null when either is missing or the estimate is not positive.
 */
export function estimateDifference(estimateTaka: number | null | undefined, contractTaka: number | null | undefined): number | null {
  if (!finite(estimateTaka) || !finite(contractTaka) || estimateTaka <= 0) return null;
  return (contractTaka - estimateTaka) / estimateTaka;
}

/** More than 20% above or below the estimate (strictly: exactly 20% is not "more than"). */
export function isFarFromEstimate(estimateTaka: number | null | undefined, contractTaka: number | null | undefined): boolean {
  const d = estimateDifference(estimateTaka, contractTaka);
  // Compared in whole basis points, so 0.2 computed as 0.20000000000000004 is still "exactly 20%".
  return d !== null && Math.round(Math.abs(d) * 10_000) > Math.round(THRESHOLDS.farFromEstimateShare * 10_000);
}

/**
 * A contract priced per unit, per month or per call-off (rate contracts, framework agreements, hire,
 * outsourced labour, diet, linen washing): its value is a rate or one period, not the package total.
 * The same words as `etl.is_rate_or_hire` (etl/build/00_rules.sql; checked against it by
 * thresholds.int.test.ts).
 */
const RATE_OR_HIRE = new RegExp(
  '\\b(framework|rate contract|unit rate|rate basis|rate schedule|per (unit|month|day|kg|litre|liter|ton|tonne|piece|pcs|hour|trip|person|head|bed)|monthly|per annum|on hire|hiring|hire of|rental|rent-a|lease|outsourc\\w*|labou?r supply|supply of (skilled|unskilled|regular|irregular|daily|casual)' +
    '|daily (basis|wage)|man ?power|msr|diet|linen washing|washing of linen|catering|cleaning service\\w*|security service\\w*|janitorial)\\b',
  'i',
);

export function isRateOrHire(text: string | null | undefined): boolean {
  return !!text && RATE_OR_HIRE.test(text);
}

/**
 * Whether a work's contract value can be set against its plan estimate at all (the page's "X% more
 * than the estimate" and `far_from_estimate`, etl/build/80_indicator.sql): not when its contracts
 * come from two or more tenders (the same package awarded twice, a yearly repeat - their sum is not
 * one package's price), not for a rate, hire or framework contract, not below 2% of the estimate.
 * Review round 1, 9 Dec 2026.
 */
export function comparableToEstimate(input: {
  estimateTaka: number | null | undefined;
  contractTaka: number | null | undefined;
  /** The tender id of each contract (null when it has none: then the contract counts on its own). */
  contractTenders: (string | null)[];
  /** Titles and descriptions of the work's plan, tender and contract records. */
  texts: (string | null | undefined)[];
}): boolean {
  const { estimateTaka, contractTaka, contractTenders, texts } = input;
  if (!finite(estimateTaka) || !finite(contractTaka) || estimateTaka <= 0 || contractTaka <= 0) return false;
  const tenders = new Set(contractTenders.map((t, i) => t ?? `own:${i}`));
  if (tenders.size !== 1) return false;
  if (contractTaka < THRESHOLDS.unitRateMaxShare * estimateTaka) return false;
  return !texts.some(isRateOrHire);
}

/** One firm's share of an office's contract value in a year is over half, with enough contracts to mean something. */
export function isDominantFirm(firmShare: number | null | undefined, officeContracts: number | null | undefined): boolean {
  return finite(firmShare) && finite(officeContracts) && firmShare > THRESHOLDS.dominantFirmShare && officeContracts >= THRESHOLDS.dominantFirmMinContracts;
}

/** Whole days from `from` to `to` (both "YYYY-MM-DD", calendar days, no time zone involved). */
export function daysBetween(from: string, to: string): number | null {
  const a = Date.parse(`${from.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${to.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86_400_000);
}

/**
 * How many bids met the tender's conditions, as far as it is known. e-GP printed 0 for every
 * contract signed by the limited tendering method (LTM) from 2012 to 2019 and most of 2020: a
 * placeholder, not a count (review round 3: 152,089 contracts read "214 bids received, 0 met the
 * conditions" beside the signed contract). Zero beside bids received and a signed contract is
 * therefore unknown (null): a contract cannot be signed when no bid met the conditions.
 */
export function bidsResponsiveKnown(received: number | null, responsive: number | null, signed: boolean): number | null {
  if (responsive === null) return null;
  if (responsive === 0 && signed && (received ?? 0) > 0) return null;
  return responsive;
}

/* ───────────── the numbers behind each indicator, read from `pub.indicator.detail` ───────────── */

export type IndicatorFacts =
  | { code: 'single_bidder'; bidsReceived: number; bidsResponsive: number | null; documentsSold: number | null }
  | { code: 'overdue'; due: string; daysPast: number; plannedCompletion: string | null; statusEnd: string | null; statusSource: string | null }
  | { code: 'far_from_estimate'; contractTaka: number; estimateTaka: number; difference: number }
  | {
      code: 'dominant_firm';
      fiscalYear: string;
      firmShare: number;
      officeContracts: number;
      firmContracts: number | null;
      firmTaka: number | null;
      officeTaka: number | null;
      firmId: string | null;
      officeId: string | null;
    };

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);
const idStr = (v: unknown): string | null => (typeof v === 'number' && Number.isFinite(v) ? String(v) : str(v));

/**
 * The facts of one indicator, or null when its detail lacks a number the sentence needs (then the
 * page shows the indicator's name and rule without a sentence, rather than a sentence with a gap).
 * `today` ("YYYY-MM-DD", Dhaka) recomputes how many days an overdue work is past its due date, so
 * the number does not lag a day behind the nightly build.
 */
export function indicatorFacts(code: IndicatorCode, detail: Record<string, unknown>, today: string): IndicatorFacts | null {
  switch (code) {
    case 'single_bidder': {
      const bids = toNumber(detail.bids_received);
      if (bids === null) return null;
      // single_bidder is set on signed contracts only (80_indicator.sql)
      return { code, bidsReceived: bids, bidsResponsive: bidsResponsiveKnown(bids, toNumber(detail.bids_responsive), true), documentsSold: toNumber(detail.documents_sold) };
    }
    case 'overdue': {
      const due = str(detail.due);
      if (!due) return null;
      const days = daysBetween(due, today) ?? toNumber(detail.days_past);
      if (days === null || days < 0) return null;
      return { code, due, daysPast: days, plannedCompletion: str(detail.planned_completion), statusEnd: str(detail.status_end), statusSource: str(detail.status_source) };
    }
    case 'far_from_estimate': {
      const contract = toNumber(detail.contract_taka);
      const estimate = toNumber(detail.estimate_taka);
      if (contract === null || estimate === null) return null;
      const difference = toNumber(detail.difference_share) ?? estimateDifference(estimate, contract);
      if (difference === null) return null;
      return { code, contractTaka: contract, estimateTaka: estimate, difference };
    }
    case 'dominant_firm': {
      const share = toNumber(detail.firm_share);
      const n = toNumber(detail.office_contracts);
      const year = str(detail.fiscal_year);
      if (share === null || n === null || !year) return null;
      return {
        code,
        fiscalYear: year,
        firmShare: share,
        officeContracts: n,
        firmContracts: toNumber(detail.firm_contracts),
        firmTaka: toNumber(detail.firm_taka),
        officeTaka: toNumber(detail.office_taka),
        firmId: idStr(detail.firm_id),
        officeId: idStr(detail.office_id),
      };
    }
  }
}

/** Whether a set of facts still meets its rule (a guard against a detail row built with other thresholds). */
export function meetsRule(facts: IndicatorFacts): boolean {
  switch (facts.code) {
    case 'single_bidder':
      return isSingleBidder(facts.bidsReceived);
    case 'overdue':
      return facts.daysPast > 0;
    case 'far_from_estimate':
      return isFarFromEstimate(facts.estimateTaka, facts.contractTaka);
    case 'dominant_firm':
      return isDominantFirm(facts.firmShare, facts.officeContracts);
  }
}

/** The order indicators are listed in on a page: the ones about this work first, then the office's pattern. */
export const INDICATOR_ORDER: readonly IndicatorCode[] = ['overdue', 'single_bidder', 'far_from_estimate', 'dominant_firm'];

export function sortIndicators<T extends { code: IndicatorCode }>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => INDICATOR_ORDER.indexOf(a.code) - INDICATOR_ORDER.indexOf(b.code));
}
