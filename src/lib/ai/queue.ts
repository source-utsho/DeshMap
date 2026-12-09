// Which works to explain next (docs/SPEC.md §13): open tenders without a text first, newest first
// (a text written for a tender that closes tomorrow is shown for a day; one for a tender published
// today, for weeks); then the works visitors opened while they had none, in the order first opened.
// Shared by the API worker (worker/ai) and the session export (scripts/ai-export-queue.ts).

import 'server-only';
import { sql as defaultSql, type Sql } from '../db';
import { getWork, type WorkFull } from '../data/works';
import { buildFactSheet, factSheetHash, type FactSheet } from './facts';
import { existingTexts, failedAttempts, listRequests, removeRequests, type RequestRow } from './store';

export type QueueReason = 'tender_open' | 'request';

export interface QueueItem {
  recordId: string;
  sourceHash: string;
  sheet: FactSheet;
  reason: QueueReason;
}

export interface QueueOptions {
  limit: number;
  /** Only one part of the queue. */
  only?: QueueReason;
  /** `${recordId} ${hash}` pairs to leave out (already in a queue file waiting for answers). */
  skip?: ReadonlySet<string>;
  /** Facts whose answers were refused this often are left out (they cost money each time). Default 2. */
  maxFailures?: number;
  /** Works read at once. */
  concurrency?: number;
}

export interface QueueResult {
  items: QueueItem[];
  /** Works looked at, by part. */
  scanned: Record<QueueReason, number>;
  /** Left out because a text exists, they were skipped, or failed too often. */
  done: number;
  skipped: number;
  givenUp: number;
}

/** The sheet and hash of a work, from any of its record ids. */
export async function sheetFor(recordId: string): Promise<{ work: WorkFull; sheet: FactSheet; sourceHash: string } | null> {
  const work = await getWork(recordId);
  if (!work) return null;
  const sheet = buildFactSheet(work);
  return { work, sheet, sourceHash: factSheetHash(sheet) };
}

async function mapPool<T, R>(items: T[], concurrency: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

export async function buildQueue(options: QueueOptions, db: Sql = defaultSql): Promise<QueueResult> {
  const { limit, only, skip = new Set(), maxFailures = 2, concurrency = 6 } = options;
  const result: QueueResult = { items: [], scanned: { tender_open: 0, request: 0 }, done: 0, skipped: 0, givenUp: 0 };
  const chunk = Math.max(20, Math.min(200, limit * 2));

  /** Reads the works, keeps those that need a text, until the queue is full. */
  async function take(recordIds: string[], reason: QueueReason): Promise<{ missing: string[]; done: string[] }> {
    const missing: string[] = [];
    const doneIds: string[] = [];
    const sheets = (await mapPool(recordIds, concurrency, (id) => sheetFor(id))).map((s, i) => ({ id: recordIds[i], s }));
    for (const { id } of sheets.filter((x) => !x.s)) missing.push(id);
    const found = sheets.filter((x): x is { id: string; s: NonNullable<typeof x.s> } => !!x.s);
    const pairs = found.map((x) => ({ recordId: x.s.work.recordId, sourceHash: x.s.sourceHash }));
    // A text written under another member's id counts too (the anchor moves when a contract is signed).
    const memberPairs = found.flatMap((x) => x.s.work.records.map((r) => ({ recordId: r.recordId, sourceHash: x.s.sourceHash })));
    const [have, failures] = await Promise.all([existingTexts(memberPairs, db), failedAttempts(pairs, db)]);
    for (const x of found) {
      result.scanned[reason]++;
      const key = `${x.s.work.recordId} ${x.s.sourceHash}`;
      if (x.s.work.records.some((r) => have.has(`${r.recordId} ${x.s.sourceHash}`))) {
        result.done++;
        doneIds.push(x.id);
        continue;
      }
      if (skip.has(key)) {
        result.skipped++;
        continue;
      }
      if ((failures.get(key) ?? 0) >= maxFailures) {
        result.givenUp++;
        continue;
      }
      if (result.items.some((i) => i.recordId === x.s.work.recordId)) continue;
      if (result.items.length < limit) result.items.push({ recordId: x.s.work.recordId, sourceHash: x.s.sourceHash, sheet: x.s.sheet, reason });
    }
    return { missing, done: doneIds };
  }

  if (only !== 'request') {
    // Open tenders, newest first: `work (stage, stage_at desc nulls last)`; stage_at is the publication date.
    // `pub` is read where the data layer reads it; `db` holds the app tables (a test database in tests).
    const open = await defaultSql<{ anchor_record_id: string }[]>`
      select anchor_record_id from pub.work where stage = 'tender_open' order by stage_at desc nulls last, work_id desc`;
    const ids = open.map((r) => r.anchor_record_id);
    for (let i = 0; i < ids.length && result.items.length < limit; i += chunk) await take(ids.slice(i, i + chunk), 'tender_open');
  }

  if (only !== 'tender_open') {
    let after: RequestRow | null = null;
    while (result.items.length < limit) {
      const page: RequestRow[] = await listRequests(chunk, after, db);
      if (page.length === 0) break;
      after = page[page.length - 1];
      const { missing, done } = await take(
        page.map((r) => r.recordId),
        'request',
      );
      // A request is answered once its work has a text; a record that left `pub` cannot be.
      await removeRequests([...missing, ...done], db);
    }
  }
  return result;
}
