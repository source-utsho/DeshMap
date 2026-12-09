// The validator's later checks (review round 1, 9 Dec 2026: claims of stage, bids and precision,
// numbers in words, names in Bangla letters) must not refuse the texts already shown on the site:
// each stored text whose facts are unchanged passes today. Reads the live database (no writes).

import { afterAll, describe, expect, it } from 'vitest';
import { sql } from '../db';
import { loadGazetteer } from './gazetteer';
import { sheetFor } from './queue';
import { describeProblems, validateAnswer } from './validate';

afterAll(async () => {
  await sql.end({ timeout: 5 });
});

describe('the stored machine-written texts', () => {
  it('still pass every check', async () => {
    const rows = await sql<{ record_id: string; source_hash: string; title_bn: string; title_en: string; summary_bn: string; summary_en: string }[]>`
      select record_id, source_hash, title_bn, title_en, summary_bn, summary_en from app.ai_text order by created_at limit 200`;
    const gazetteer = await loadGazetteer();
    let checked = 0;
    for (const r of rows) {
      const found = await sheetFor(r.record_id);
      if (!found || found.sourceHash !== r.source_hash) continue;
      const split = (s: string) => s.split('\n');
      const v = validateAnswer({ title_bn: r.title_bn, title_en: r.title_en, summary_bn: split(r.summary_bn), summary_en: split(r.summary_en) }, found.sheet, { gazetteer });
      expect(v.ok ? '' : describeProblems(v.problems), r.record_id).toBe('');
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  }, 60_000);
});
