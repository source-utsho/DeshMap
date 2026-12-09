// The place shading (docs/DESIGN.md "Colour"): a single-hue 5-step ramp from --surface-2 to
// --accent, quantile classes, a legend that is always visible, "no data" hatched. Isomorphic: the
// tile server puts each place's ramp step into the tile, and the legend shows the same classes.

import { TOKENS } from '../design/tokens';
import type { Theme } from '../theme';

export const RAMP_STEPS = 5;

/** One class of the legend: the smallest and largest value in it, and the ramp step it is drawn in. */
export interface LegendClass {
  lo: number;
  hi: number;
  /** 0 (lightest) … 4 (darkest). */
  ramp: number;
}

export interface Scale {
  /** Lowest first. Empty when no place has a value. */
  classes: LegendClass[];
  /** Some places have no value at all (taka per person where the population is not known). */
  noData: boolean;
}

/** No value: drawn hatched, never white and never as zero. */
export const NO_DATA = -1;

/**
 * Quantile classes over the values of the places on the map. The lightest step means none: zero is
 * a class of its own ("no works now" is a fact, and differs from "a few"), and it is the only thing
 * drawn that light — the step is almost the paper's colour, so a place with works never looks
 * empty. The positive values are split into up to four equal-count classes on the other four
 * steps. Classes hold real values (lo and hi are values that occur), so the legend never shows a
 * bound no place has, and ties never straddle two classes.
 */
export function buildScale(values: readonly (number | null)[], steps = RAMP_STEPS): Scale {
  const data = values.filter((v): v is number => v !== null && Number.isFinite(v) && v >= 0);
  const noData = data.length < values.length;
  if (data.length === 0) return { classes: [], noData };

  const hasZero = data.some((v) => v === 0);
  const positives = data.filter((v) => v > 0).sort((a, b) => a - b);
  const groups: { lo: number; hi: number }[] = [];
  if (hasZero) groups.push({ lo: 0, hi: 0 });

  const wanted = Math.max(1, steps - 1);
  const p = positives.length;
  let start = 0;
  for (let i = 0; i < wanted && start < p; i++) {
    // The last value of the i-th equal share; a run of equal values stays in one class.
    let end = Math.max(start, Math.ceil(((i + 1) * p) / wanted) - 1);
    while (end + 1 < p && positives[end + 1] === positives[end]) end += 1;
    groups.push({ lo: positives[start], hi: positives[end] });
    start = end + 1;
  }

  const firstPositive = hasZero ? 1 : 0;
  const nPositive = groups.length - firstPositive;
  const classes = groups.map((g, i) => {
    if (hasZero && i === 0) return { ...g, ramp: 0 };
    const j = i - firstPositive;
    // Spread over steps 1 … 4; a single class of works takes the darkest.
    const ramp = nPositive === 1 ? RAMP_STEPS - 1 : 1 + Math.round((j * (RAMP_STEPS - 2)) / (nPositive - 1));
    return { ...g, ramp };
  });
  return { classes, noData };
}

/** The ramp step of a value on a scale, or NO_DATA. */
export function rampOf(scale: Scale, value: number | null): number {
  if (value === null || !Number.isFinite(value) || value < 0) return NO_DATA;
  for (const c of scale.classes) if (value <= c.hi) return c.ramp;
  const last = scale.classes[scale.classes.length - 1];
  return last ? last.ramp : NO_DATA;
}

/* ───────────── the ramp's colours, interpolated in OKLab so the steps look evenly spaced ───────────── */

type Vec3 = [number, number, number];

function hexToRgb(hex: string): Vec3 {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const toLinear = (c: number) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (c: number) => {
  const s = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(s * 255)));
};

/** sRGB hex → OKLab (Björn Ottosson's matrices). */
export function toOklab(hex: string): Vec3 {
  const [r, g, b] = hexToRgb(hex).map(toLinear) as Vec3;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function fromOklab([L, a, bb]: Vec3): string {
  const l = (L + 0.3963377774 * a + 0.2158037573 * bb) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * bb) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * bb) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(fromLinear);
  return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** The five fill colours of the ramp in a theme, lightest (least) first. */
export function rampColors(theme: Theme): string[] {
  const from = toOklab(TOKENS[theme]['surface-2']);
  const to = toOklab(TOKENS[theme].accent);
  return Array.from({ length: RAMP_STEPS }, (_, i) => {
    const t = i / (RAMP_STEPS - 1);
    return fromOklab([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t]);
  });
}
