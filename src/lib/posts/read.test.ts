// The SQL of read.ts, read as text: where exactly a photo was taken (`spot`) is opened by the
// moderator's console and by nothing else (docs/specs/network-3-posts, C12, C14), so no read of a
// screen names it. (All columns at once, `f.*`, and the clear picture kept beside a blurred one are
// refused in every file by ./visible.test.ts.)

import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { RECORD_PREFIXES } from '../ids/record';

vi.mock('../db', () => ({ sql: () => Promise.resolve([]) }));
const { oldPlanThen, photoVersion } = await import('./read');
const { toCard } = await import('../data/card');

/** The strings and templates of a file, without its comments. */
function strings(text: string): string[] {
  const source = ts.createSourceFile('read.ts', text, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) found.push(node.getText());
    else ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const namesSpot = (text: string) => strings(text).filter((s) => /\bspot\b/i.test(s));

describe('the SQL of read.ts', () => {
  it('does not name the spot of a photo', () => {
    const text = readFileSync(new URL('./read.ts', import.meta.url), 'utf8');
    expect(strings(text).filter((s) => s.includes('app.post_photo')).length).toBeGreaterThan(0);
    expect(namesSpot(text)).toEqual([]);
  });

  it('would be seen to', () => {
    expect(namesSpot('sql`select f.photo_id, f.spot from app.post_photo f`')).toHaveLength(1);
    expect(namesSpot('sql`select 1 from app.post_photo f where ${rough ? sql`f.rough` : sql`f.spot is null`}`')).toHaveLength(1);
    expect(namesSpot('// the spot\nsql`select f.photo_id from app.post_photo f`')).toEqual([]);
  });
});

// "No tender seen", or "no later news" where none is expected: toCard tells them apart by the address
// of the work, and a post keeps the address it had that day.
describe('an old plan of the day of the post', () => {
  it.each(Object.keys(RECORD_PREFIXES))('%s-… has the words its card had', (prefix) => {
    const id = `${prefix}-1`;
    const card = toCard({ anchor_record_id: id, work_type: 'road', stage: 'planned', plan_stale: true } as never, '2026-12-25');
    expect(card.planStale).toBeTruthy();
    expect(oldPlanThen({ page_id: id, plan_stale_then: true })).toBe(card.planStale);
    expect(oldPlanThen({ page_id: id, plan_stale_then: false })).toBe(false);
  });
});

describe('photoVersion', () => {
  it('is a few letters that change with the file and do not give its name away', () => {
    const name = `ab/${'ab_-'.repeat(8)}`;
    expect(photoVersion(name)).toMatch(/^[A-Za-z0-9_-]{8}$/);
    expect(photoVersion(name)).toBe(photoVersion(name));
    expect(photoVersion(name)).not.toBe(photoVersion(`ab/${'ab_-'.repeat(7)}ab_A`));
  });
});
