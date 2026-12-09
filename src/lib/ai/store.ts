// app.ai_text, app.ai_spend, app.ai_request and app.ai_batch (db/migrations/200_ai_text.sql).
// Server only. Every function takes the database client last, so integration tests can point it
// at deshmap_test.

import 'server-only';
import { sql as defaultSql, type Sql } from '../db';
import type { Answer } from './validate';

export type AiOrigin = 'session' | 'api';

export interface AiText {
  recordId: string;
  sourceHash: string;
  titleBn: string;
  titleEn: string;
  summaryBn: string[];
  summaryEn: string[];
  model: string;
  origin: AiOrigin;
  promptVersion: string;
  createdAt: string;
}

interface AiTextRow {
  record_id: string;
  source_hash: string;
  title_bn: string;
  title_en: string;
  summary_bn: string;
  summary_en: string;
  model: string;
  origin: AiOrigin;
  prompt_version: string;
  created_at: Date;
}

const toText = (r: AiTextRow): AiText => ({
  recordId: r.record_id,
  sourceHash: r.source_hash,
  titleBn: r.title_bn,
  titleEn: r.title_en,
  summaryBn: r.summary_bn.split('\n'),
  summaryEn: r.summary_en.split('\n'),
  model: r.model,
  origin: r.origin,
  promptVersion: r.prompt_version,
  createdAt: r.created_at.toISOString(),
});

/** The text written for these facts, under any of the work's record ids (the newest when several). */
export async function findAiText(recordIds: string[], sourceHash: string, db: Sql = defaultSql): Promise<AiText | null> {
  if (recordIds.length === 0) return null;
  const rows = await db<AiTextRow[]>`
    select record_id, source_hash, title_bn, title_en, summary_bn, summary_en, model, origin, prompt_version, created_at
      from app.ai_text
     where record_id = any(${recordIds}) and source_hash = ${sourceHash}
     order by created_at desc
     limit 1`;
  return rows[0] ? toText(rows[0]) : null;
}

/** Which of these (record id, hash) pairs already have a text. Keys are `${recordId} ${hash}`. */
export async function existingTexts(pairs: { recordId: string; sourceHash: string }[], db: Sql = defaultSql): Promise<Set<string>> {
  if (pairs.length === 0) return new Set();
  const rows = await db<{ k: string }[]>`
    select t.record_id || ' ' || t.source_hash as k
      from app.ai_text t
      join unnest(${pairs.map((p) => p.recordId)}::text[], ${pairs.map((p) => p.sourceHash)}::text[]) as q(record_id, source_hash)
        on q.record_id = t.record_id and q.source_hash = t.source_hash`;
  return new Set(rows.map((r) => r.k));
}

export interface SaveTextInput {
  recordId: string;
  sourceHash: string;
  answer: Answer;
  model: string;
  origin: AiOrigin;
  promptVersion: string;
}

/** Stores a checked text. An existing text for the same facts is kept unless `replace`. */
export async function saveAiText(input: SaveTextInput, options: { replace?: boolean } = {}, db: Sql = defaultSql): Promise<'inserted' | 'replaced' | 'exists'> {
  const values = {
    record_id: input.recordId,
    source_hash: input.sourceHash,
    title_bn: input.answer.title_bn,
    title_en: input.answer.title_en,
    summary_bn: input.answer.summary_bn.join('\n'),
    summary_en: input.answer.summary_en.join('\n'),
    model: input.model,
    origin: input.origin,
    prompt_version: input.promptVersion,
  };
  if (options.replace) {
    const rows = await db<{ inserted: boolean }[]>`
      insert into app.ai_text ${db(values)}
      on conflict (record_id, source_hash) do update
         set title_bn = excluded.title_bn, title_en = excluded.title_en, summary_bn = excluded.summary_bn,
             summary_en = excluded.summary_en, model = excluded.model, origin = excluded.origin,
             prompt_version = excluded.prompt_version, created_at = now()
      returning (xmax = 0) as inserted`;
    return rows[0]?.inserted ? 'inserted' : 'replaced';
  }
  const rows = await db`insert into app.ai_text ${db(values)} on conflict (record_id, source_hash) do nothing returning 1`;
  return rows.length ? 'inserted' : 'exists';
}

/* ───────────────────────── spend ───────────────────────── */

export type SpendOutcome = 'accepted' | 'rejected' | 'refusal' | 'error' | 'max_tokens' | 'stale';

export interface SpendInput {
  model: string;
  recordId?: string | null;
  sourceHash?: string | null;
  batchId?: string | null;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  costUsd: number;
  outcome: SpendOutcome;
  detail?: string | null;
}

export async function recordSpend(s: SpendInput, db: Sql = defaultSql): Promise<void> {
  await db`
    insert into app.ai_spend ${db({
      model: s.model,
      record_id: s.recordId ?? null,
      source_hash: s.sourceHash ?? null,
      batch_id: s.batchId ?? null,
      input_tokens: s.inputTokens,
      output_tokens: s.outputTokens,
      cache_read_tokens: s.cacheReadTokens ?? 0,
      cache_write_tokens: s.cacheWriteTokens ?? 0,
      cost_usd: s.costUsd,
      outcome: s.outcome,
      detail: s.detail ? s.detail.slice(0, 2000) : null,
    })}`;
}

export interface SpendSummary {
  /** Spent, all time. */
  spentUsd: number;
  /** The worst case of batches sent and not yet collected. */
  reservedUsd: number;
  calls: number;
}

/** All-time spend plus what open batches may still cost: the number the cap is checked against. */
export async function spendSummary(db: Sql = defaultSql): Promise<SpendSummary> {
  const [row] = await db<{ spent: string; calls: number; reserved: string }[]>`
    select (select coalesce(sum(cost_usd), 0) from app.ai_spend)::text as spent,
           (select count(*) from app.ai_spend)::int as calls,
           (select coalesce(sum(est_max_usd), 0) from app.ai_batch where status = 'in_progress')::text as reserved`;
  return { spentUsd: Number(row.spent), reservedUsd: Number(row.reserved), calls: row.calls };
}

/** How often answers for these facts were already paid for and refused (the worker gives up after two). */
export async function failedAttempts(pairs: { recordId: string; sourceHash: string }[], db: Sql = defaultSql): Promise<Map<string, number>> {
  if (pairs.length === 0) return new Map();
  const rows = await db<{ k: string; n: number }[]>`
    select s.record_id || ' ' || s.source_hash as k, count(*)::int as n
      from app.ai_spend s
      join unnest(${pairs.map((p) => p.recordId)}::text[], ${pairs.map((p) => p.sourceHash)}::text[]) as q(record_id, source_hash)
        on q.record_id = s.record_id and q.source_hash = s.source_hash
     where s.outcome <> 'accepted'
     group by 1`;
  return new Map(rows.map((r) => [r.k, r.n]));
}

/* ───────────────────────── visitor requests ───────────────────────── */

/** A visitor opened this work and it had no text: count the view. */
export async function recordRequest(recordId: string, db: Sql = defaultSql): Promise<void> {
  await db`
    insert into app.ai_request (record_id) values (${recordId})
    on conflict (record_id) do update set last_at = now(), views = app.ai_request.views + 1`;
}

export async function removeRequests(recordIds: string[], db: Sql = defaultSql): Promise<void> {
  if (recordIds.length) await db`delete from app.ai_request where record_id = any(${recordIds})`;
}

export interface RequestRow {
  recordId: string;
  firstAt: string;
  views: number;
}

/** Requests in the order works were first opened; pass the last row back to read on. */
export async function listRequests(limit: number, after: RequestRow | null = null, db: Sql = defaultSql): Promise<RequestRow[]> {
  // first_at travels as text: a JS Date would cut its microseconds and the keyset would repeat rows.
  const rows = await db<{ record_id: string; first_at: string; views: number }[]>`
    select record_id, first_at::text as first_at, views from app.ai_request
     ${after ? db`where (first_at, record_id) > (${after.firstAt}::timestamptz, ${after.recordId})` : db``}
     order by first_at, record_id
     limit ${limit}`;
  return rows.map((r) => ({ recordId: r.record_id, firstAt: r.first_at, views: r.views }));
}

/* ───────────────────────── batches ───────────────────────── */

export interface BatchItem {
  customId: string;
  recordId: string;
  sourceHash: string;
  /** The fact sheet the request was written from (JSON), so the answer is checked against it. */
  sheet: unknown;
}

export async function saveBatch(b: { batchId: string; model: string; estMaxUsd: number; items: BatchItem[] }, db: Sql = defaultSql): Promise<void> {
  await db`
    insert into app.ai_batch ${db({
      batch_id: b.batchId,
      model: b.model,
      n_requests: b.items.length,
      est_max_usd: b.estMaxUsd,
      items: db.json(b.items as unknown as Parameters<typeof db.json>[0]),
    })}`;
}

export async function openBatches(db: Sql = defaultSql): Promise<{ batchId: string; model: string; items: BatchItem[]; createdAt: string }[]> {
  const rows = await db<{ batch_id: string; model: string; items: BatchItem[]; created_at: Date }[]>`
    select batch_id, model, items, created_at from app.ai_batch where status = 'in_progress' order by created_at`;
  return rows.map((r) => ({ batchId: r.batch_id, model: r.model, items: r.items, createdAt: r.created_at.toISOString() }));
}

export async function closeBatch(batchId: string, status: 'ended' | 'failed', db: Sql = defaultSql): Promise<void> {
  await db`update app.ai_batch set status = ${status}, ended_at = now() where batch_id = ${batchId}`;
}
