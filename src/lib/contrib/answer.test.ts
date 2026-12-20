import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ANSWER_CHOICES_MAX, answerOffer, groupAnswers, mergeChoices, toAnswerChoice } from './answer';
import { answerBody } from './bodies';
import { CONTRIBUTION_KINDS } from './rules';

describe('groupAnswers', () => {
  it('groups by work, the work first answered first, every work kept', () => {
    const groups = groupAnswers([
      { workKey: 'w-b', recordId: 'b1', approvedAt: '2026-12-02T10:00:00.000Z' },
      { workKey: 'w-a', recordId: 'a1', approvedAt: '2026-12-03T10:00:00.000Z' },
      { workKey: 'w-a', recordId: 'a2', approvedAt: '2026-12-04T10:00:00.000Z' },
      { workKey: 'w-a', recordId: 'a3', approvedAt: '2026-12-05T10:00:00.000Z' },
    ]);
    // Three say a, one says b: b still comes first, because it was answered first. Nothing wins.
    expect(groups.map((g) => [g.workKey, g.count])).toEqual([
      ['w-b', 1],
      ['w-a', 3],
    ]);
  });

  it('keeps the first answer of a work, whatever order they come in', () => {
    const [g] = groupAnswers([
      { workKey: 'w', recordId: 'late', approvedAt: '2026-12-09T00:00:00.000Z' },
      { workKey: 'w', recordId: 'early', approvedAt: '2026-12-01T00:00:00.000Z' },
    ]);
    expect(g).toEqual({ workKey: 'w', count: 2, firstAt: '2026-12-01T00:00:00.000Z', recordId: 'early' });
  });

  it('orders works answered at the same moment by their address', () => {
    const at = '2026-12-01T00:00:00.000Z';
    expect(groupAnswers([{ workKey: 'z', recordId: 'z', approvedAt: at }, { workKey: 'm', recordId: 'm', approvedAt: at }]).map((g) => g.workKey)).toEqual(['m', 'z']);
  });

  it('has nothing to say with no answers', () => {
    expect(groupAnswers([])).toEqual([]);
  });
});

describe('answerOffer', () => {
  it('offers the chooser on an approved report with a photo up', () => {
    expect(answerOffer({ reportStatus: 'approved', photosUp: 2, own: null })).toBe('open');
  });

  it('says the own answer is waiting or published instead of offering a second one', () => {
    expect(answerOffer({ reportStatus: 'approved', photosUp: 1, own: 'pending' })).toBe('waiting');
    expect(answerOffer({ reportStatus: 'approved', photosUp: 1, own: 'approved' })).toBe('answered');
  });

  it('offers nothing on a report not published or with no photo left', () => {
    expect(answerOffer({ reportStatus: 'pending', photosUp: 2, own: null })).toBe('none');
    expect(answerOffer({ reportStatus: 'removed', photosUp: 2, own: null })).toBe('none');
    expect(answerOffer({ reportStatus: 'approved', photosUp: 0, own: null })).toBe('none');
  });
});

describe('mergeChoices', () => {
  it('keeps each work once, in the order first met', () => {
    const merged = mergeChoices([[{ recordId: 'a' }, { recordId: 'b' }], [{ recordId: 'b' }, { recordId: 'c' }]]);
    expect(merged.map((m) => m.recordId)).toEqual(['a', 'b', 'c']);
  });

  it('stops at the cap', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ recordId: `r${i}` }));
    expect(mergeChoices([many])).toHaveLength(ANSWER_CHOICES_MAX);
    expect(mergeChoices([many.slice(0, 2), many.slice(2)], 3).map((m) => m.recordId)).toEqual(['r0', 'r1', 'r2']);
  });
});

describe('answerBody', () => {
  it('takes a report number and a record, nothing else of note', () => {
    expect(answerBody.safeParse({ kind: 'answer', openReportId: '42', recordId: 'egp-123' }).success).toBe(true);
    expect(answerBody.safeParse({ kind: 'answer', openReportId: '042', recordId: 'egp-123' }).success).toBe(false);
    expect(answerBody.safeParse({ kind: 'answer', openReportId: 'x', recordId: 'egp-123' }).success).toBe(false);
    expect(answerBody.safeParse({ kind: 'answer', openReportId: '42' }).success).toBe(false);
  });
});

describe('the database (migration 145)', () => {
  const sql = readFileSync(join(process.cwd(), 'db/migrations/145_report_answers.sql'), 'utf8');

  it('accepts every kind the code knows', () => {
    const list = /contribution_kind_check check \(kind in \(([^)]*)\)\)/.exec(sql)?.[1] ?? '';
    expect(list.split(',').map((s) => s.trim().replace(/'/g, ''))).toEqual([...CONTRIBUTION_KINDS]);
  });

  it('keeps one standing answer per device and report', () => {
    expect(sql).toMatch(/create unique index contribution_answer_once\s+on app\.contribution \(open_report_id, identity_id\)\s+where kind = 'answer' and status in \('pending', 'approved'\)/);
  });
});

describe('toAnswerChoice', () => {
  it('keeps only what tells works apart', () => {
    const card = { workId: '9', recordId: 'egp-1', headlineBn: 'ক', headlineEn: 'A', title: 'T', stage: 'under_way' as const, keyDate: '2026-11-01', valueTaka: '100', firm: { firmId: 'f', name: 'F' } };
    expect(toAnswerChoice(card)).toEqual({ recordId: 'egp-1', headlineBn: 'ক', headlineEn: 'A', title: 'T', stage: 'under_way', date: '2026-11-01' });
  });
});
