// app.ai_* against the test database (deshmap_test, migrated by src/test/int-setup.ts).

import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import { factSheetHash } from './facts';
import {
  existingTexts,
  failedAttempts,
  findAiText,
  listRequests,
  recordRequest,
  recordSpend,
  removeRequests,
  saveAiText,
  saveBatch,
  closeBatch,
  spendSummary,
} from './store';
import { CANAL_ANSWER, CANAL_SHEET } from './test-fixtures';

const db = testSql();
const HASH = factSheetHash(CANAL_SHEET);

beforeEach(async () => {
  await db`delete from app.ai_text`;
  await db`delete from app.ai_spend`;
  await db`delete from app.ai_request`;
  await db`delete from app.ai_batch`;
});
afterAll(async () => {
  await db.end();
});

describe('ai_text', () => {
  it('stores a text once per record and facts, finds it under any member id, replaces only when asked', async () => {
    const input = { recordId: 'T-1389645', sourceHash: HASH, answer: CANAL_ANSWER, model: 'claude-opus-5-5', origin: 'session' as const, promptVersion: 'dm-ai-1' };
    expect(await saveAiText(input, {}, db)).toBe('inserted');
    expect(await saveAiText(input, {}, db)).toBe('exists');
    const found = await findAiText(['P-1', 'T-1389645'], HASH, db);
    expect(found?.summaryBn).toEqual(CANAL_ANSWER.summary_bn);
    expect(found?.origin).toBe('session');
    // Other facts: no text.
    expect(await findAiText(['T-1389645'], '0'.repeat(32), db)).toBeNull();
    expect(await saveAiText({ ...input, model: 'claude-haiku-5-5', origin: 'api' }, { replace: true }, db)).toBe('replaced');
    expect((await findAiText(['T-1389645'], HASH, db))?.model).toBe('claude-haiku-5-5');
    expect(await existingTexts([{ recordId: 'T-1389645', sourceHash: HASH }, { recordId: 'T-2', sourceHash: HASH }], db)).toEqual(new Set([`T-1389645 ${HASH}`]));
  });

  it('refuses rows that break the table rules', async () => {
    const bad = { recordId: 'not-an-id', sourceHash: HASH, answer: CANAL_ANSWER, model: 'm', origin: 'session' as const, promptVersion: 'dm-ai-1' };
    await expect(saveAiText(bad, {}, db)).rejects.toThrow();
    await expect(saveAiText({ ...bad, recordId: 'T-1', sourceHash: 'xyz' }, {}, db)).rejects.toThrow();
  });
});

describe('ai_spend', () => {
  it('sums all spend with what open batches reserve, and counts refused answers per facts', async () => {
    await recordSpend({ model: 'claude-haiku-5-5', recordId: 'T-1', sourceHash: HASH, inputTokens: 3000, outputTokens: 900, costUsd: 0.00075, outcome: 'rejected', detail: 'x' }, db);
    await recordSpend({ model: 'claude-haiku-5-5', recordId: 'T-1', sourceHash: HASH, inputTokens: 3000, outputTokens: 900, costUsd: 0.00075, outcome: 'accepted' }, db);
    await saveBatch({ batchId: 'msgbatch_1', model: 'claude-haiku-5-5', estMaxUsd: 0.5, items: [{ customId: 'w0_T-2', recordId: 'T-2', sourceHash: HASH, sheet: {} }] }, db);
    expect(await spendSummary(db)).toEqual({ spentUsd: 0.0015, reservedUsd: 0.5, calls: 2 });
    await closeBatch('msgbatch_1', 'ended', db);
    expect((await spendSummary(db)).reservedUsd).toBe(0);
    expect(await failedAttempts([{ recordId: 'T-1', sourceHash: HASH }], db)).toEqual(new Map([[`T-1 ${HASH}`, 1]]));
  });
});

describe('ai_request', () => {
  it('counts views per work, lists them in the order first opened, and forgets answered ones', async () => {
    await recordRequest('T-1', db);
    await recordRequest('T-2', db);
    await recordRequest('T-1', db);
    const first = await listRequests(1, null, db);
    expect(first).toMatchObject([{ recordId: 'T-1', views: 2 }]);
    expect(await listRequests(5, first[0], db)).toMatchObject([{ recordId: 'T-2', views: 1 }]);
    await removeRequests(['T-1'], db);
    expect((await listRequests(5, null, db)).map((r) => r.recordId)).toEqual(['T-2']);
  });
});
