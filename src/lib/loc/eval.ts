// Scoring a location method against ground truth (docs/LOCATE.md "Gates"): the share of placements
// within a distance of the truth, its Wilson 95% lower bound, the median error, and whether a
// gate's bar (app.loc_gate.threshold) is met. Used by scripts/loc-eval.ts on the back-test of
// method 3 (named institution → gazetteer point) against coordinates typed in records.

/** Wilson score interval, lower end, 95% (z = 1.96). 0 when there is nothing to measure. */
export function wilsonLower(hits: number, n: number, z = 1.96): number {
  if (n <= 0) return 0;
  const p = hits / n;
  const z2 = z * z;
  return (p + z2 / (2 * n) - z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n);
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export interface Placement {
  /** Metres from the placed point to the truth; null when nothing was placed. */
  errorM: number | null;
}

export interface Score {
  n: number;
  hits: number;
  precision: number;
  wilsonLo: number;
  within500: number;
  medianErrM: number | null;
  /** Share more than 500 m from the truth: the "typed pin and match apart" disagreement. */
  apart500: number;
}

export function score(placements: Placement[], withinM = 150): Score {
  const placed = placements.filter((p): p is { errorM: number } => p.errorM != null);
  const n = placed.length;
  const hits = placed.filter((p) => p.errorM <= withinM).length;
  const w500 = placed.filter((p) => p.errorM <= 500).length;
  return {
    n,
    hits,
    precision: n ? hits / n : 0,
    wilsonLo: wilsonLower(hits, n),
    within500: n ? w500 / n : 0,
    medianErrM: median(placed.map((p) => p.errorM)),
    apart500: n ? (n - w500) / n : 0,
  };
}

/** The bar of a gazetteer gate, as stored in app.loc_gate.threshold. */
export interface GazetteerBar {
  within_m?: number;
  precision?: number;
  wilson_lo?: number;
  n_min?: number;
  disagreement_max?: number;
}

export interface Verdict {
  passed: boolean;
  reasons: string[];
}

/** Every part of the bar that names a number must be met; a missing part is not checked. */
export function judge(s: Score, bar: GazetteerBar, disagreement: number | null = null): Verdict {
  const reasons: string[] = [];
  if (bar.n_min != null && s.n < bar.n_min) reasons.push(`${s.n} cases, fewer than ${bar.n_min}`);
  if (bar.precision != null && s.precision < bar.precision)
    reasons.push(`precision ${s.precision.toFixed(4)} below ${bar.precision}`);
  if (bar.wilson_lo != null && s.wilsonLo < bar.wilson_lo)
    reasons.push(`Wilson lower bound ${s.wilsonLo.toFixed(4)} below ${bar.wilson_lo}`);
  if (bar.disagreement_max != null && disagreement != null && disagreement > bar.disagreement_max)
    reasons.push(`disagreement ${disagreement.toFixed(4)} above ${bar.disagreement_max}`);
  if (s.n === 0) reasons.push('nothing placed');
  return { passed: reasons.length === 0, reasons };
}

/**
 * Why `loc:eval --record` must refuse, or null when it may write. A recorded row goes to
 * app.loc_gate_eval and the back-test then sets app.loc_gate from it, so it may only measure the
 * live build tables (bld) and the live gold set (app): a measurement of a dry run's private copy
 * (LOC_BLD_SCHEMA / LOC_GOLD_SCHEMA) is printed only, never recorded, in either mode.
 */
export function recordRefusal(record: boolean, bldSchema: string, goldSchema: string): string | null {
  if (!record) return null;
  if (bldSchema !== 'bld') return `--record measures the live build: not a copy in LOC_BLD_SCHEMA (${bldSchema})`;
  if (goldSchema !== 'app') return `--record measures the gold set itself: not a copy in LOC_GOLD_SCHEMA (${goldSchema})`;
  return null;
}

/**
 * Whether the typed-pin back-test of `loc:eval` may record a row for a gate whose threshold names
 * `bar`: only when that bar is the back-test itself. Since migration 306 gazetteer_a's bar is a hand
 * read of two-list pins, so a back-test row must not open or close it.
 */
export function backtestRecords(bar: string | undefined): boolean {
  return bar === 'typed_pin_backtest';
}
