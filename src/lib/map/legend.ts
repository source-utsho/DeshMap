// The legend of the place shading: which classes the zoom's tier is shaded in for the chosen metric,
// and how their bounds read (docs/DESIGN.md "Colour": the legend is always visible). Isomorphic:
// the server computes the classes (src/lib/map/server/data.ts), the browser labels them.

import { formatCount, formatTaka } from '../format';
import type { Lang } from '../i18n/lang';
import type { Scale } from './choropleth';
import type { Metric } from './metric';
import type { ZoomTier } from './tiers';

/** The shading scales of every zoom tier for every metric, and the data version they were made from. */
export interface Legend {
  version: string;
  tiers: Record<ZoomTier, Record<Metric, Scale>>;
}

/** A value as the legend writes it: counts compact past a thousand, taka in lakh/crore. */
export function legendValue(metric: Metric, value: number, lang: Lang): string {
  // "2.5k" as on the chips: "2.5 thousand" broke the English legend onto three lines (review round 2)
  if (metric === 'works') return formatCount(value, lang, { compact: true, shortUnit: true });
  return formatTaka(value, lang);
}

/** The two ends of a scale, for the compact legend under the colour bar. */
export function legendEnds(scale: Scale, metric: Metric, lang: Lang): { low: string; high: string } | null {
  const first = scale.classes[0];
  const last = scale.classes[scale.classes.length - 1];
  if (!first || !last) return null;
  return { low: legendValue(metric, first.lo, lang), high: legendValue(metric, last.hi, lang) };
}

/** Each class as "lo–hi" (or one value when lo = hi), lightest first. */
export function legendRanges(scale: Scale, metric: Metric, lang: Lang): { ramp: number; text: string }[] {
  return scale.classes.map((c) => ({
    ramp: c.ramp,
    text: c.lo === c.hi ? legendValue(metric, c.lo, lang) : `${legendValue(metric, c.lo, lang)}–${legendValue(metric, c.hi, lang)}`,
  }));
}
