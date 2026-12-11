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
// readers apart on at most 15% of items (agreement >= 85%) and an audit precision of 95% or more
// (lower bound >= 92% for sites).

/** Wilson score lower bound, 95%, as etl/build/loc_gate_eval.sh computes it. */
export function wilsonLower(hits: number, n: number): number {
  if (n <= 0) return 0;
  const z = 1.96;
  const p = hits / n;
  return (p + (z * z) / (2 * n) - z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
}

export interface AgentGateStats {
  /** Items with answers from two or more labels on the current hash. */
  nItems: number;
  /** Of those, the items whose readers agree (accepted or agreed_no_site). */
  nAgree: number;
  /** Audits of accepted decisions with a verdict right or wrong (unsure is left out and counted apart). */
  nAudited: number;
  nRight: number;
  nUnsure: number;
}

export interface AgentThreshold {
  precision: number;
  wilson_lo?: number;
  reader_disagreement_max: number;
  /** Not in migration 300's rows: the defaults below apply. */
  n_min_audit?: number;
  n_min_items?: number;
}

/** The smallest samples a gate can pass on (an audit of 10 cannot show 95%). */
export const AGENT_GATE_DEFAULTS = { n_min_audit: 30, n_min_items: 50 } as const;

export interface AgentGateResult {
  agreement: number | null;
  disagreement: number | null;
  precision: number | null;
  wilsonLo: number | null;
  passed: boolean;
  why: string[];
}

export function judgeAgentGate(s: AgentGateStats, t: AgentThreshold): AgentGateResult {
  const why: string[] = [];
  const nMinItems = t.n_min_items ?? AGENT_GATE_DEFAULTS.n_min_items;
  const nMinAudit = t.n_min_audit ?? AGENT_GATE_DEFAULTS.n_min_audit;
  const agreement = s.nItems ? s.nAgree / s.nItems : null;
  const disagreement = agreement === null ? null : 1 - agreement;
  const precision = s.nAudited ? s.nRight / s.nAudited : null;
  const wilsonLo = s.nAudited ? wilsonLower(s.nRight, s.nAudited) : null;
  if (s.nItems < nMinItems) why.push(`only ${s.nItems} items answered by two readers; at least ${nMinItems}`);
  if (disagreement !== null && disagreement > t.reader_disagreement_max) {
    why.push(`readers disagree on ${(disagreement * 100).toFixed(1)}%; at most ${(t.reader_disagreement_max * 100).toFixed(0)}%`);
  }
  if (s.nAudited < nMinAudit) why.push(`only ${s.nAudited} audited decisions with a verdict; at least ${nMinAudit}`);
  if (precision !== null && precision < t.precision) why.push(`audit precision ${(precision * 100).toFixed(1)}%; at least ${(t.precision * 100).toFixed(0)}%`);
  if (t.wilson_lo !== undefined && wilsonLo !== null && wilsonLo < t.wilson_lo) {
    why.push(`audit lower bound ${(wilsonLo * 100).toFixed(1)}%; at least ${(t.wilson_lo * 100).toFixed(0)}%`);
  }
  return { agreement, disagreement, precision, wilsonLo, passed: why.length === 0, why };
}

/** How many accepted decisions an import sends to the audit: 5%, at least 10 (all when fewer). */
export function auditDrawSize(accepted: number): number {
  return Math.min(accepted, Math.max(10, Math.ceil(accepted * 0.05)));
}
