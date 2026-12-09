// The queue against the live `pub` (read) with the app tables in deshmap_test (write).

import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from '../db';
import { testSql } from '../../test/db';
import { buildQueue, sheetFor } from './queue';
import { recordRequest, saveAiText } from './store';
import { CANAL_ANSWER } from './test-fixtures';

const db = testSql();

beforeEach(async () => {
  await db`delete from app.ai_text`;
  await db`delete from app.ai_spend`;
  await db`delete from app.ai_request`;
});
afterAll(async () => {
  await db.end();
});

describe('buildQueue', () => {
  it('puts open tenders first, newest first, and leaves out those with a text for their facts', async () => {
    const first = await buildQueue({ limit: 3, only: 'tender_open' }, db);
    expect(first.items).toHaveLength(3);
    for (const item of first.items) {
      expect(item.reason).toBe('tender_open');
      expect(item.sheet.stage.key).toBe('tender_open');
      expect((await sheetFor(item.recordId))?.sourceHash).toBe(item.sourceHash);
    }
    const published = first.items.map((i) => i.sheet.dates.find((d) => d.kind === 'tender_published')?.date ?? '');
    expect([...published].sort().reverse()).toEqual(published);

    const done = first.items[0];
    await saveAiText({ recordId: done.recordId, sourceHash: done.sourceHash, answer: CANAL_ANSWER, model: 'test', origin: 'session', promptVersion: 'dm-ai-1' }, {}, db);
    const again = await buildQueue({ limit: 3, only: 'tender_open' }, db);
    expect(again.items.map((i) => i.recordId)).not.toContain(done.recordId);
    expect(again.done).toBeGreaterThanOrEqual(1);

    // A work already waiting in a queue file is skipped too.
    const skipped = await buildQueue({ limit: 1, only: 'tender_open', skip: new Set([`${again.items[0].recordId} ${again.items[0].sourceHash}`]) }, db);
    expect(skipped.items[0].recordId).not.toBe(again.items[0].recordId);
  });

  it('then the works visitors opened; a request for a record no longer in pub is dropped', async () => {
    const [completed] = await sql<{ anchor_record_id: string }[]>`select anchor_record_id from pub.work where stage = 'completed' limit 1`;
    await recordRequest(completed.anchor_record_id, db);
    await recordRequest('T-1', db);
    const q = await buildQueue({ limit: 5, only: 'request' }, db);
    expect(q.items.map((i) => [i.recordId, i.reason])).toEqual([[completed.anchor_record_id, 'request']]);
    expect((await db`select record_id from app.ai_request`).map((r) => r.record_id)).toEqual([completed.anchor_record_id]);
  });
});
