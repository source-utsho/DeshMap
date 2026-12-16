import { describe, expect, it } from 'vitest';
import { auditDrawSize, decide, decideParts, judgeAgentGate, outcomeOf, scoreBacktest, wilsonLower, type StoredAnswer } from './decide';

const ans = (label: string, pick: string, featureId: string | null = null, extra: Partial<StoredAnswer> = {}): StoredAnswer => ({
  recordId: 'C-1', inputHash: 'a'.repeat(32), task: 'site', sessionLabel: label, pick, featureId, coarserPlaceId: null, ...extra,
});

describe('decide', () => {
  it('accepts when two readers pick the same feature, though their ids differ', () => {
    expect(decide([ans('q-a', 'c1a2', 'osm:n7'), ans('q-b', 'c9f0', 'osm:n7')])).toEqual({ status: 'accepted', featureId: 'osm:n7', end: null, labels: ['q-a', 'q-b'] });
  });
  it('places nothing when they differ, or when one says none', () => {
    expect(decide([ans('q-a', 'c1a2', 'osm:n7'), ans('q-b', 'c9f0', 'lged_edu:aa')]).status).toBe('disagree');
    expect(decide([ans('q-a', 'c1a2', 'osm:n7'), ans('q-b', 'none')]).status).toBe('disagree');
  });
  it('records agreement on a word, which places nothing', () => {
    expect(decide([ans('q-a', 'none'), ans('q-b', 'none')])).toMatchObject({ status: 'agreed_no_site', word: 'none' });
    expect(decide([ans('q-a', 'ambiguous'), ans('q-b', 'ambiguous')]).status).toBe('agreed_no_site');
    const c = (l: string, place: string) => ans(l, 'coarser', null, { coarserPlaceId: place });
    expect(decide([c('q-a', 'u-1'), c('q-b', 'u-1')])).toMatchObject({ status: 'agreed_no_site', word: 'coarser:u-1' });
    expect(decide([c('q-a', 'u-1'), c('q-b', 'z-2')]).status).toBe('disagree');
  });
  it('waits for a second label: one reader answering twice is still one reader', () => {
    expect(decide([ans('q-a', 'c1', 'osm:n7')]).status).toBe('waiting');
    expect(decide([ans('q-a', 'c1', 'osm:n7'), ans('q-a', 'c1', 'osm:n7')]).status).toBe('waiting');
    expect(decide([]).status).toBe('waiting');
  });
  it('decides a stretch by its end', () => {
    const s = (l: string, pick: string) => ans(l, pick, null, { task: 'stretch' });
    expect(decide([s('q-a', 'end2'), s('q-b', 'end2')])).toMatchObject({ status: 'accepted', end: 'end2', featureId: null });
    expect(decide([s('q-a', 'end1'), s('q-b', 'end2')]).status).toBe('disagree');
    expect(decide([s('q-a', 'unknown'), s('q-b', 'unknown')]).status).toBe('agreed_no_site');
    expect(outcomeOf({ task: 'site', pick: 'end1', featureId: null, coarserPlaceId: null })).toBe('word:end1');
  });
  it('needs every reader to agree when there are three', () => {
    expect(decide([ans('a', 'c1', 'osm:n7'), ans('b', 'c2', 'osm:n7'), ans('c', 'c3', 'osm:n7')]).status).toBe('accepted');
    expect(decide([ans('a', 'c1', 'osm:n7'), ans('b', 'c2', 'osm:n7'), ans('c', 'none')]).status).toBe('disagree');
  });
});

describe('decideParts', () => {
  const acc = (f: string) => ({ status: 'accepted' as const, featureId: f, end: null, labels: ['a', 'b'] });
  it('places a work naming several institutions only when every part is agreed, on different features', () => {
    expect(decideParts([{ part: 1, decision: acc('osm:1') }, { part: 2, decision: acc('osm:2') }], 2)).toEqual({ status: 'placed', featureIds: ['osm:1', 'osm:2'] });
    expect(decideParts([{ part: 1, decision: acc('osm:1') }], 2)).toEqual({ status: 'not_placed', why: 'parts_missing' });
    expect(decideParts([{ part: 1, decision: acc('osm:1') }, { part: 2, decision: { status: 'disagree', outcomes: [], labels: [] } }], 2).status).toBe('not_placed');
    expect(decideParts([{ part: 1, decision: acc('osm:1') }, { part: 2, decision: acc('osm:1') }], 2)).toEqual({ status: 'not_placed', why: 'parts_same_site' });
  });
});

describe('the agent gates', () => {
  const site = { precision: 0.95, wilson_lo: 0.92, reader_disagreement_max: 0.15 };
  it('match the Wilson bound of loc_gate_eval.sh', () => {
    expect(wilsonLower(119, 119)).toBeCloseTo(0.96875, 4);
    expect(wilsonLower(0, 0)).toBe(0);
  });
  const bt = { nItems: 80, nAccepted: 60, nHit: 60 };
  it('pass at agreement >= 85%, audit >= 95% with a lower bound >= 92%, and a back-test as good', () => {
    const r = judgeAgentGate({ nItems: 400, nAgree: 344, nRight: 119, nWrong: 0, nUnsure: 0, backtest: bt }, site);
    expect(r.passed).toBe(true);
    expect(r.agreement).toBeCloseTo(0.86, 5);
    expect(r.backtestPrecision).toBe(1);
  });
  it('count an unsure verdict as not right (independent check of L4: 30 right and 500 unsure passed)', () => {
    const dir = { precision: 0.95, reader_disagreement_max: 0.15 };
    const r = judgeAgentGate({ nItems: 60, nAgree: 60, nRight: 30, nWrong: 0, nUnsure: 500, backtest: bt }, dir);
    expect(r.passed).toBe(false);
    expect(r.nAudited).toBe(530);
    expect(r.why).toEqual(['audit precision 5.7%; at least 95% (500 unsure count as not right)']);
    // a few unsure verdicts still cost precision
    expect(judgeAgentGate({ nItems: 400, nAgree: 344, nRight: 116, nWrong: 0, nUnsure: 4, backtest: bt }, site).why).toEqual(['audit lower bound 91.7%; at least 92% (4 unsure count as not right)']);
    expect(judgeAgentGate({ nItems: 400, nAgree: 344, nRight: 110, nWrong: 0, nUnsure: 10, backtest: bt }, site).passed).toBe(false);
  });
  it('fail with the reasons, each measured', () => {
    const ok = { nWrong: 0, nUnsure: 0, backtest: bt };
    expect(judgeAgentGate({ ...ok, nItems: 400, nAgree: 330, nRight: 119 }, site).why).toEqual(['readers disagree on 17.5%; at most 15%']);
    expect(judgeAgentGate({ ...ok, nItems: 400, nAgree: 380, nRight: 94, nWrong: 6 }, site).why[0]).toMatch(/audit precision 94.0%/);
    // 30 of 30 is 100% but its lower bound is 88.6%: too few audits for sites
    expect(judgeAgentGate({ ...ok, nItems: 400, nAgree: 380, nRight: 30 }, site).why).toEqual(['audit lower bound 88.6%; at least 92%']);
    // direction has no lower bound in its threshold, but a floor on the number audited
    const dir = { precision: 0.95, reader_disagreement_max: 0.15 };
    expect(judgeAgentGate({ ...ok, nItems: 100, nAgree: 90, nRight: 29, nWrong: 1 }, dir).passed).toBe(true);
    expect(judgeAgentGate({ ...ok, nItems: 100, nAgree: 90, nRight: 10 }, dir).why).toEqual(['only 10 audited decisions; at least 30']);
    expect(judgeAgentGate({ ...ok, nItems: 10, nAgree: 10, nRight: 40 }, dir).why).toEqual(['only 10 items answered by two readers; at least 50']);
  });
  it('need a back-test against known answers (round-2 plan: agent picks at least 95%)', () => {
    const good = { nItems: 400, nAgree: 380, nRight: 120, nWrong: 0, nUnsure: 0 };
    expect(judgeAgentGate({ ...good, backtest: null }, site).why).toEqual(['no back-test measured (pass --backtest <table of items whose answer is known>)']);
    expect(judgeAgentGate({ ...good, backtest: { nItems: 50, nAccepted: 20, nHit: 20 } }, site).why).toEqual(['only 20 accepted back-test decisions; at least 50', 'back-test lower bound 83.9%; at least 92%']);
    const r = judgeAgentGate({ ...good, backtest: { nItems: 120, nAccepted: 100, nHit: 93 } }, site);
    expect(r.why).toEqual(['back-test precision 93.0%; at least 95%', 'back-test lower bound 86.3%; at least 92%']);
    // the bar is the audit's unless the threshold names its own; an owner may rule it off
    expect(judgeAgentGate({ ...good, backtest: { nItems: 120, nAccepted: 100, nHit: 93 } }, { ...site, backtest_precision: 0.9, backtest_wilson_lo: 0.85 }).passed).toBe(true);
    expect(judgeAgentGate({ ...good, backtest: null }, { ...site, backtest: false }).passed).toBe(true);
  });
  it('score a back-test decision by the distance to the typed pin, or the known end', () => {
    const acc = (featureId: string | null, end: 'end1' | 'end2' | null = null) => ({ status: 'accepted' as const, featureId, end, labels: ['a', 'b'] });
    const truth = { m: { 'osm:n1': 40, 'osm:n2': 151 } };
    expect(scoreBacktest(acc('osm:n1'), truth)).toBe('hit');
    expect(scoreBacktest(acc('osm:n2'), truth)).toBe('miss');
    expect(scoreBacktest(acc('osm:n3'), truth)).toBe('miss'); // no distance known: never a hit
    expect(scoreBacktest(acc('osm:n2'), truth, 500)).toBe('hit');
    expect(scoreBacktest({ status: 'agreed_no_site', word: 'none', labels: ['a', 'b'] }, truth)).toBeNull();
    expect(scoreBacktest(acc(null, 'end1'), { zero_end: 'end1' })).toBe('hit');
    expect(scoreBacktest(acc(null, 'end2'), { zero_end: 'end1' })).toBe('miss');
  });
  it('audits 5% of accepted decisions, at least 10', () => {
    expect([0, 4, 10, 150, 200, 1000].map((n) => auditDrawSize(n))).toEqual([0, 4, 10, 10, 10, 50]);
    expect(auditDrawSize(200, 50)).toBe(50); // the orchestrator may audit more, to reach the gate's floor
  });
});
