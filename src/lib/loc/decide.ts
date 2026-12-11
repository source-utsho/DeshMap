// The decision rule of the agent-session path (docs/LOCATE.md, method 7), and the gate measures.
// The same rule is written in SQL in etl/build/loc_agent_rules.sql (etl.loc_decisions), which the
// nightly build uses; loc.int.test.ts runs both on the same answers.
//
//   accepted        two or more answers from different session labels on the current hash, all for
//                   the same candidate (by feature_id, since each reader's ids differ) or the same end
//   agreed_no_site  they all give the same word (none, ambiguous, multi_site, the same coarser place,
//                   unknown): the readers agree, and nothing is placed
//   disagree        they differ: nothing is placed; pnpm loc:disagreements lists it for a person
//   waiting         fewer than two labels so far
//
// A work naming several institutions is placed only when every part is accepted, each on its own
// feature.

export interface StoredAnswer {
  recordId: string;
  inputHash: string;
  task: 'site' | 'stretch';
  sessionLabel: string;
  pick: string;
  featureId: string | null;
  coarserPlaceId: string | null;
}

export type Decision =
  | { status: 'accepted'; featureId: string | null; end: 'end1' | 'end2' | null; labels: string[] }
  | { status: 'agreed_no_site'; word: string; labels: string[] }
  | { status: 'disagree'; outcomes: string[]; labels: string[] }
  | { status: 'waiting'; labels: string[] };

/** What an answer says, comparable across readers: the feature, the end, or the word. */
export function outcomeOf(a: Pick<StoredAnswer, 'task' | 'pick' | 'featureId' | 'coarserPlaceId'>): string {
  if (a.featureId) return `feature:${a.featureId}`;
  if (a.task === 'stretch' && (a.pick === 'end1' || a.pick === 'end2')) return `end:${a.pick}`;
  if (a.pick === 'coarser') return `coarser:${a.coarserPlaceId}`;
  return `word:${a.pick}`;
}

/** Decides one item from its answers on the current hash (answers on other hashes must be left out first). */
export function decide(answers: StoredAnswer[]): Decision {
  const labels = [...new Set(answers.map((a) => a.sessionLabel))].sort();
  if (labels.length < 2) return { status: 'waiting', labels };
  const outcomes = [...new Set(answers.map(outcomeOf))].sort();
  if (outcomes.length > 1) return { status: 'disagree', outcomes, labels };
  const [o] = outcomes;
  if (o.startsWith('feature:')) return { status: 'accepted', featureId: o.slice('feature:'.length), end: null, labels };
  if (o.startsWith('end:')) return { status: 'accepted', featureId: null, end: o.slice('end:'.length) as 'end1' | 'end2', labels };
  return { status: 'agreed_no_site', word: o.replace(/^word:/, ''), labels };
}

export type WorkDecision = { status: 'placed'; featureIds: string[] } | { status: 'not_placed'; why: 'part_not_accepted' | 'parts_same_site' | 'parts_missing' };

/** A multi-site work: every part accepted, on different features. */
export function decideParts(parts: { part: number; decision: Decision }[], nParts: number): WorkDecision {
  if (new Set(parts.map((p) => p.part)).size < nParts) return { status: 'not_placed', why: 'parts_missing' };
  const ids: string[] = [];
  for (const p of parts) {
    if (p.decision.status !== 'accepted' || !p.decision.featureId) return { status: 'not_placed', why: 'part_not_accepted' };
    ids.push(p.decision.featureId);
  }
  if (new Set(ids).size < ids.length) return { status: 'not_placed', why: 'parts_same_site' };
  return { status: 'placed', featureIds: ids };
}

// ---------------------------------------------------------------------------------------------
// Gate measures: agent_site and agent_direction (app.loc_gate.threshold, migration 300): the two
// readers apart on at most 15% of items (agreement >= 85%), an audit precision of 95% or more
// (lower bound >= 92% for sites), and a back-test against ground truth (docs/LOCATE.md "Gates";
// the round-2 plan: "Tier B and agent picks: at least 95%" on works with typed coordinates).
//
// An audit verdict `unsure` counts as not right: a gate measured only on the decisions an auditor
// could confirm would let through, as pins, all the ones it could not (independent check of L4).

/** Wilson score lower bound, 95%, as etl/build/loc_gate_eval.sh computes it. */
export function wilsonLower(hits: number, n: number): number {
  if (n <= 0) return 0;
  const z = 1.96;
  const p = hits / n;
  return (p + (z * z) / (2 * n) - z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
}

/** Back-test of the readers' decisions on items whose answer is known (a typed pin; a road's known zero end). */
export interface BacktestStats {
  /** Back-test items answered by two or more readers on their current hash. */
  nItems: number;
  /** Of those, the accepted decisions (a feature or an end): what the method would have drawn. */
  nAccepted: number;
  /** Of the accepted, those right: the feature within `backtest_m` of the typed pin, or the known end. */
  nHit: number;
}

export interface AgentGateStats {
  /** Items with answers from two or more labels on the current hash. */
  nItems: number;
  /** Of those, the items whose readers agree (accepted or agreed_no_site). */
  nAgree: number;
  /** Audit verdicts on accepted decisions. `unsure` counts in the audited total and not as right. */
  nRight: number;
  nWrong: number;
  nUnsure: number;
  /** null: no back-test set was measured. */
  backtest: BacktestStats | null;
}

export interface AgentThreshold {
  precision: number;
  wilson_lo?: number;
  reader_disagreement_max: number;
  /** Not in migration 300's rows: the defaults below apply. */
  n_min_audit?: number;
  n_min_items?: number;
  /** false only by an owner's ruling: the gate then passes without a back-test. */
  backtest?: boolean;
  backtest_precision?: number;
  backtest_wilson_lo?: number;
  n_min_backtest?: number;
  /** A site pick is right when the feature lies within this many metres of the typed pin. */
  backtest_m?: number;
}

/** The smallest samples a gate can pass on (an audit of 10 cannot show 95%), and the back-test's bars. */
export const AGENT_GATE_DEFAULTS = { n_min_audit: 30, n_min_items: 50, n_min_backtest: 50, backtest_m: 150 } as const;

export interface AgentGateResult {
  agreement: number | null;
  disagreement: number | null;
  /** right / (right + wrong + unsure). */
  precision: number | null;
  wilsonLo: number | null;
  nAudited: number;
  backtestPrecision: number | null;
  backtestWilsonLo: number | null;
  passed: boolean;
  why: string[];
}

const pc = (x: number) => `${(x * 100).toFixed(1)}%`;
const pc0 = (x: number) => `${(x * 100).toFixed(0)}%`;

export function judgeAgentGate(s: AgentGateStats, t: AgentThreshold): AgentGateResult {
  const why: string[] = [];
  const nMinItems = t.n_min_items ?? AGENT_GATE_DEFAULTS.n_min_items;
  const nMinAudit = t.n_min_audit ?? AGENT_GATE_DEFAULTS.n_min_audit;
  const nAudited = s.nRight + s.nWrong + s.nUnsure;
  const agreement = s.nItems ? s.nAgree / s.nItems : null;
  const disagreement = agreement === null ? null : 1 - agreement;
  const precision = nAudited ? s.nRight / nAudited : null;
  const wilsonLo = nAudited ? wilsonLower(s.nRight, nAudited) : null;
  if (s.nItems < nMinItems) why.push(`only ${s.nItems} items answered by two readers; at least ${nMinItems}`);
  if (disagreement !== null && disagreement > t.reader_disagreement_max) {
    why.push(`readers disagree on ${pc(disagreement)}; at most ${pc0(t.reader_disagreement_max)}`);
  }
  if (nAudited < nMinAudit) why.push(`only ${nAudited} audited decisions; at least ${nMinAudit}`);
  const unsureNote = s.nUnsure ? ` (${s.nUnsure} unsure count as not right)` : '';
  if (precision !== null && precision < t.precision) why.push(`audit precision ${pc(precision)}; at least ${pc0(t.precision)}${unsureNote}`);
  if (t.wilson_lo !== undefined && wilsonLo !== null && wilsonLo < t.wilson_lo) {
    why.push(`audit lower bound ${pc(wilsonLo)}; at least ${pc0(t.wilson_lo)}${unsureNote}`);
  }

  let backtestPrecision: number | null = null;
  let backtestWilsonLo: number | null = null;
  if (t.backtest !== false) {
    const b = s.backtest;
    const nMinBt = t.n_min_backtest ?? AGENT_GATE_DEFAULTS.n_min_backtest;
    const btBar = t.backtest_precision ?? t.precision;
    const btLo = t.backtest_wilson_lo ?? t.wilson_lo;
    if (!b) why.push('no back-test measured (pass --backtest <table of items whose answer is known>)');
    else {
      backtestPrecision = b.nAccepted ? b.nHit / b.nAccepted : null;
      backtestWilsonLo = b.nAccepted ? wilsonLower(b.nHit, b.nAccepted) : null;
      if (b.nAccepted < nMinBt) why.push(`only ${b.nAccepted} accepted back-test decisions; at least ${nMinBt}`);
      if (backtestPrecision !== null && backtestPrecision < btBar) why.push(`back-test precision ${pc(backtestPrecision)}; at least ${pc0(btBar)}`);
      if (btLo !== undefined && backtestWilsonLo !== null && backtestWilsonLo < btLo) {
        why.push(`back-test lower bound ${pc(backtestWilsonLo)}; at least ${pc0(btLo)}`);
      }
    }
  }
  return { agreement, disagreement, precision, wilsonLo, nAudited, backtestPrecision, backtestWilsonLo, passed: why.length === 0, why };
}

/**
 * The truth of a back-test item (the `truth` column of a back-test table, never in the payload and
 * never shown to a reader): for a site, each candidate's distance in whole metres from the work's
 * typed pin (computed in the database; no coordinate leaves it); for a stretch, the end that is
 * chainage 0 (`end1` = the line's start).
 */
export type BacktestTruth = { m: Record<string, number> } | { zero_end: 'end1' | 'end2' };

/** 'hit' or 'miss' for an accepted decision, null for anything that would draw nothing. */
export function scoreBacktest(d: Decision, truth: BacktestTruth, maxM: number = AGENT_GATE_DEFAULTS.backtest_m): 'hit' | 'miss' | null {
  if (d.status !== 'accepted') return null;
  if (d.featureId) {
    const m = 'm' in truth ? truth.m[d.featureId] : undefined;
    return m !== undefined && m <= maxM ? 'hit' : 'miss';
  }
  return 'zero_end' in truth && truth.zero_end === d.end ? 'hit' : 'miss';
}

/** How many accepted decisions should have been sent to the audit: 5%, at least `atLeast` (all when fewer). */
export function auditDrawSize(accepted: number, atLeast = 10): number {
  return Math.min(accepted, Math.max(atLeast, Math.ceil(accepted * 0.05)));
}
