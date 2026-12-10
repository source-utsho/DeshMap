// The rules of the place, firm and office pages that are not drawing: how stage counts are split,
// how places inside are grouped and measured, how precisely a place's works are known, ordinals.
// Isomorphic and pure; tested in rules.test.ts.

import { formatFiscalYear, toDigits } from '@/lib/format';
import { placeName, type AnyPlaceTier, type Lang, type Precision, type StageKey, type Translator } from '@/lib/i18n';
import type { PlaceRef, PlaceSummary } from '@/lib/data';
import type { StageCount } from '@/lib/data/profiles';

/**
 * Stages in the order a work moves through them: the order of every stage breakdown on these
 * pages. Overdue and "completion not published" sit with "under way", which they split.
 */
export const STAGE_ORDER: readonly StageKey[] = [
  'planned',
  'tender_open',
  'tender_closed',
  'under_way',
  'overdue',
  'completion_unpublished',
  'completed',
  'cancelled',
];

/** Sorts stage counts into STAGE_ORDER and drops the empty ones. */
export function orderStages(rows: readonly StageCount[]): StageCount[] {
  const byStage = new Map<StageKey, number>();
  for (const r of rows) byStage.set(r.stage, (byStage.get(r.stage) ?? 0) + r.n);
  return STAGE_ORDER.flatMap((stage) => {
    const n = byStage.get(stage) ?? 0;
    return n > 0 ? [{ stage, n }] : [];
  });
}

export interface StageStatRow {
  /** The work's stage, as `place_stat.stage` holds it (under way includes the two below). */
  key: string;
  n: number;
  nOverdue: number;
  nCompletionUnpublished: number;
}

/**
 * `place_stat` keeps overdue works and works whose completion is not published inside
 * `under_way` and counts them apart (docs/DATA.md "Stage and overdue"); a breakdown shows them as
 * three stages that add up to the same total.
 */
export function stageCountsFromStats(rows: readonly StageStatRow[]): StageCount[] {
  const out: StageCount[] = [];
  for (const r of rows) {
    if (r.key === 'under_way') {
      const overdue = Math.max(0, r.nOverdue);
      const unpublished = Math.max(0, r.nCompletionUnpublished);
      out.push({ stage: 'under_way', n: Math.max(0, r.n - overdue - unpublished) }, { stage: 'overdue', n: overdue }, { stage: 'completion_unpublished', n: unpublished });
    } else if ((STAGE_ORDER as readonly string[]).includes(r.key)) {
      out.push({ stage: r.key as StageKey, n: r.n });
    }
  }
  return orderStages(out);
}

/* ───────────── ordinals ───────────── */

const BN_ORDINAL: Record<number, string> = { 1: '১ম', 2: '২য়', 3: '৩য়', 4: '৪র্থ', 5: '৫ম', 6: '৬ষ্ঠ', 7: '৭ম', 8: '৮ম', 9: '৯ম', 10: '১০ম' };

/** 1 → "১ম" / "1st", 22 → "২২তম" / "22nd", 13 → "১৩তম" / "13th". */
export function ordinal(n: number, lang: Lang): string {
  const whole = Math.trunc(n);
  if (lang === 'bn') return BN_ORDINAL[whole] ?? `${toDigits(whole, 'bn')}তম`;
  const tens = whole % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[whole % 10] ?? 'th';
  return `${whole}${suffix}`;
}

/* ───────────── rank among the places of the parent ───────────── */

/**
 * "জনপ্রতি মূল্যে গাজীপুর জেলার ৫টি উপজেলার মধ্যে ২য়।" — null when there is nothing to rank against.
 * A place with no value that year is not ranked, and a tie is said (review round 7: every union at
 * Tk 0 read "2nd of 10", the rank after the one union with money).
 */
export function rankSentence(place: { tier: AnyPlaceTier }, summary: PlaceSummary, parent: PlaceRef | null, lang: Lang, t: Translator, perPerson: boolean): string | null {
  if (!parent || !summary.nSiblings || summary.nSiblings < 2 || place.tier === 'national') return null;
  const tier = place.tier as Exclude<AnyPlaceTier, 'national'>;
  if (summary.rankInParent === null) {
    const value = summary.takaPrevFy === null ? null : Number(summary.takaPrevFy);
    if (value !== null && value > 0) return null;
    return t('place.perPerson.rankNone', {
      year: formatFiscalYear(summary.prevFiscalYear, lang),
      parent: placeName(parent, lang, 'of'),
      count: summary.nSiblings,
      tiers: t(`place.tiers.${tier}`),
    });
  }
  const ranked = t('place.perPerson.rank', {
    by: perPerson ? t('place.perPerson.rankBy.perPerson') : t('place.perPerson.rankBy.taka', { year: formatFiscalYear(summary.prevFiscalYear, lang) }),
    parent: placeName(parent, lang, 'of'),
    count: summary.nSiblings,
    tiers: t(`place.tiers.${tier}`),
    rank: ordinal(summary.rankInParent, lang),
  });
  const sentence = summary.nTiedInParent > 0 ? `${ranked} ${t('place.perPerson.rankTied', { n: summary.nTiedInParent })}` : ranked;
  // The places with no population are not in a ranking per person, and the reader is told so
  // (review round 5: "4th of 12" counted one without a figure).
  return perPerson && summary.nSiblingsLeftOut > 0 ? `${sentence} ${t('place.perPerson.rankLeftOut', { n: summary.nSiblingsLeftOut })}` : sentence;
}

/* ───────────── places inside a place ───────────── */

/** The tiers inside a place, main tier first: a district's upazilas before its city corporation. */
const CHILD_TIER_ORDER: readonly AnyPlaceTier[] = ['division', 'district', 'upazila', 'city_corporation', 'union', 'pourashava'];

export interface TieredChild {
  tier: AnyPlaceTier;
  rankInParent: number | null;
}

/** Children grouped by tier, groups in CHILD_TIER_ORDER, each group in rank order. */
export function groupByTier<T extends TieredChild>(children: readonly T[]): { tier: AnyPlaceTier; items: T[] }[] {
  const groups = new Map<AnyPlaceTier, T[]>();
  for (const c of children) groups.set(c.tier, [...(groups.get(c.tier) ?? []), c]);
  return CHILD_TIER_ORDER.filter((tier) => groups.has(tier)).map((tier) => ({
    tier,
    items: [...groups.get(tier)!].sort((a, b) => (a.rankInParent ?? Infinity) - (b.rankInParent ?? Infinity)),
  }));
}

export interface MeasuredChild {
  takaPerPersonPrevFy: string | null;
  takaPrevFy: string | null;
}

export type ChildMeasure = 'perPerson' | 'takaPrevFy';

/**
 * What a group of places inside is ranked and coloured by — the measure `place_summary` ranks
 * them by: taka per person last fiscal year where the population is known for most of them, else
 * last year's taka. One measure per group, so no map mixes the two.
 */
export function childMeasure(children: readonly MeasuredChild[]): ChildMeasure {
  const withPerPerson = children.filter((c) => c.takaPerPersonPrevFy !== null).length;
  return withPerPerson > 0 && withPerPerson >= children.length / 2 ? 'perPerson' : 'takaPrevFy';
}

/** The value of a child on that measure; null when it is not known (no population). */
export function childValue(child: MeasuredChild, measure: ChildMeasure): number | null {
  const raw = measure === 'perPerson' ? child.takaPerPersonPrevFy : child.takaPrevFy;
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/* ───────────── how precisely a place's works are known ───────────── */

/** The coarsest precision a place's own works can have: a union's are known at least to the union. */
export function ownPrecision(tier: AnyPlaceTier): Precision {
  switch (tier) {
    case 'union':
      return 3;
    case 'pourashava':
    case 'upazila':
    case 'city_corporation':
      return 4;
    case 'district':
    case 'division':
      return 5;
    default:
      return 6;
  }
}

export interface PlacementFacts {
  total: number;
  /** Works known only as "somewhere in this place" (or, for the country, not placed at all). */
  vague: number;
  /** vague / total, 0–1. */
  share: number;
  /** The precision `vague` stands for. */
  precision: Precision;
}

/**
 * The honest line of a place page: how many of its works are known no more precisely than the
 * place itself (docs/SPEC.md §4 "how many works could not be placed below this level"). For a
 * division that means "only the district is known"; for the country, "not placed".
 */
export function placementFacts(tier: AnyPlaceTier, rows: readonly { precision: Precision; n: number }[]): PlacementFacts {
  const precision = ownPrecision(tier);
  const total = rows.reduce((s, r) => s + r.n, 0);
  const vague = rows.filter((r) => r.precision >= precision).reduce((s, r) => s + r.n, 0);
  return { total, vague, share: total > 0 ? vague / total : 0, precision };
}
