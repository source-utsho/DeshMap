import { describe, expect, it } from 'vitest';
import { auditDrawSize, decide, decideParts, judgeAgentGate, outcomeOf, wilsonLower, type StoredAnswer } from './decide';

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
  it('pass at agreement >= 85% and audit >= 95% with a lower bound >= 92%', () => {
    const r = judgeAgentGate({ nItems: 400, nAgree: 344, nAudited: 120, nRight: 119, nUnsure: 3 }, site);
    expect(r.passed).toBe(true);
    expect(r.agreement).toBeCloseTo(0.86, 5);
  });
  it('fail with the reasons, each measured', () => {
    expect(judgeAgentGate({ nItems: 400, nAgree: 330, nAudited: 120, nRight: 119, nUnsure: 0 }, site).why).toEqual(['readers disagree on 17.5%; at most 15%']);
    expect(judgeAgentGate({ nItems: 400, nAgree: 380, nAudited: 100, nRight: 94, nUnsure: 0 }, site).why[0]).toMatch(/audit precision 94.0%/);
    // 30 of 30 is 100% but its lower bound is 88.6%: too few audits for sites
    expect(judgeAgentGate({ nItems: 400, nAgree: 380, nAudited: 30, nRight: 30, nUnsure: 0 }, site).why).toEqual(['audit lower bound 88.6%; at least 92%']);
    // direction has no lower bound in its threshold, but a floor on the number audited
    const dir = { precision: 0.95, reader_disagreement_max: 0.15 };
    expect(judgeAgentGate({ nItems: 100, nAgree: 90, nAudited: 30, nRight: 29, nUnsure: 0 }, dir).passed).toBe(true);
    expect(judgeAgentGate({ nItems: 100, nAgree: 90, nAudited: 10, nRight: 10, nUnsure: 0 }, dir).why).toEqual(['only 10 audited decisions with a verdict; at least 30']);
    expect(judgeAgentGate({ nItems: 10, nAgree: 10, nAudited: 40, nRight: 40, nUnsure: 0 }, dir).why).toEqual(['only 10 items answered by two readers; at least 50']);
  });
  it('audits 5% of accepted decisions, at least 10', () => {
    expect([0, 4, 10, 150, 200, 1000].map(auditDrawSize)).toEqual([0, 4, 10, 10, 10, 50]);
  });
});
