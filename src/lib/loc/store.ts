// Database side of the agent-session path: the current items (pub.loc_candidate, written by step
// 36), the answers and audits (app.loc_answer, app.loc_audit, migration 300) and the gate
// measurements (app.loc_gate_eval). Every function takes its client, so tests and the pilot run on
// deshmap_test; the candidates' table is a parameter for the same reason (default pub.loc_candidate).

import type { Sql } from '../db';
import type { BacktestTruth, StoredAnswer } from './decide';
import { inputHash, PayloadSchema, type CandidateRow, type QueueKind, type Task } from './item';
import { LOC_PROMPT_VERSION } from './prompt';
import type { CheckedAnswer } from './validate';

export const DEFAULT_CANDIDATES = 'pub.loc_candidate';

export function checkTableName(t: string): string {
  if (!/^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*$/.test(t)) throw new Error(`not a schema.table name: ${t}`);
  return t;
}

interface Raw {
  record_id: string;
  work_id: string | null;
  task: Task;
  part: number;
  n_parts: number;
  priority: number;
  input_hash: string | null;
  payload: unknown;
}

/**
 * A row as an item. The hash step 37 stored must be the one this code computes (etl.loc_hash_basis
 * and hashBasis are one rule written twice); a row where they differ is refused, never exported.
 */
export function toRow(r: Raw): CandidateRow {
  const payload = PayloadSchema.parse(r.payload);
  const mine = inputHash(r.record_id, r.part, payload);
  if (r.input_hash && r.input_hash !== mine) {
    throw new Error(`${r.record_id} part ${r.part}: the stored input_hash ${r.input_hash} is not the one computed here (${mine}): the SQL and TypeScript hash rules differ`);
  }
  return { recordId: r.record_id, workId: r.work_id, task: r.task, part: r.part, nParts: r.n_parts, priority: r.priority, inputHash: r.input_hash ?? mine, payload };
}

/**
 * Items of one queue kind that still need answers (fewer than two session labels on their current
 * hash), first by priority (open tenders, then under way by value: step 36 sets it). For `multi`
 * the limit counts works and every part of a work comes along. `skip` holds "record hash" pairs
 * already waiting in a queue file.
 */
export async function listCandidates(db: Sql, table: string, kind: QueueKind, limit: number, skip: Set<string> = new Set()): Promise<CandidateRow[]> {
  const t = checkTableName(table);
  const rows = await db<Raw[]>`
    select c.record_id, c.work_id, c.task, c.part, c.n_parts, c.priority, c.input_hash, c.payload
      from ${db(t)} c
     where c.task = ${kind === 'stretch' ? 'stretch' : 'site'}
       and (c.n_parts > 1) = ${kind === 'multi'}
       and (select count(distinct a.session_label) from app.loc_answer a
             where a.record_id = c.record_id and a.input_hash = c.input_hash and a.task = c.task) < 2
     order by c.priority, c.record_id, c.part`;
  const out: CandidateRow[] = [];
  const works = new Set<string>();
  for (const r of rows) {
    const row = toRow(r);
    if (skip.has(`${row.recordId} ${row.inputHash}`)) continue;
    if (!works.has(row.recordId)) {
      if (works.size >= limit) break;
      works.add(row.recordId);
    }
    out.push(row);
  }
  return out;
}

/** The item an answer names, if its hash is still current. */
export async function getCandidate(db: Sql, table: string, recordId: string, hash: string): Promise<CandidateRow | null> {
  const [r] = await db<Raw[]>`
    select record_id, work_id, task, part, n_parts, priority, input_hash, payload
      from ${db(checkTableName(table))} where record_id = ${recordId} and input_hash = ${hash}`;
  return r ? toRow(r) : null;
}

/** Stores one checked answer; a second answer of the same label to the same item is not stored again. */
export async function saveAnswer(
  db: Sql,
  a: CheckedAnswer,
  sessionLabel: string,
  model: string,
  origin: 'session' | 'api' = 'session',
): Promise<'saved' | 'exists'> {
  const rows = await db`
    insert into app.loc_answer (record_id, input_hash, task, session_label, pick, feature_id, coarser_place_id, reason, note, model, origin, prompt_version)
    values (${a.recordId}, ${a.inputHash}, ${a.task}, ${sessionLabel}, ${a.pick}, ${a.featureId}, ${a.coarserPlaceId}, ${a.reason}, ${a.note},
            ${model}, ${origin}, ${LOC_PROMPT_VERSION})
    on conflict (record_id, input_hash, task, session_label) do nothing
    returning answer_id`;
  return rows.length ? 'saved' : 'exists';
}

export interface CurrentAnswer extends StoredAnswer {
  part: number;
  nParts: number;
  workId: string | null;
  model: string;
  reason: string;
  note: string | null;
}

/** Answers on items' current hashes (answers to stale hashes are left out: they are never read again). */
export async function currentAnswers(db: Sql, table: string, task?: Task): Promise<CurrentAnswer[]> {
  const rows = await db<
    { record_id: string; input_hash: string; task: Task; session_label: string; pick: string; feature_id: string | null; coarser_place_id: string | null;
      part: number; n_parts: number; work_id: string | null; model: string; reason: string; note: string | null }[]
  >`
    select a.record_id, a.input_hash, a.task, a.session_label, a.pick, a.feature_id, a.coarser_place_id,
           c.part, c.n_parts, c.work_id, a.model, a.reason, a.note
      from app.loc_answer a
      join ${db(checkTableName(table))} c on c.record_id = a.record_id and c.input_hash = a.input_hash and c.task = a.task
     where ${task ?? null}::text is null or a.task = ${task ?? null}
     order by a.record_id, c.part, a.session_label`;
  return rows.map((r) => ({
    recordId: r.record_id, inputHash: r.input_hash, task: r.task, sessionLabel: r.session_label, pick: r.pick, featureId: r.feature_id,
    coarserPlaceId: r.coarser_place_id, part: r.part, nParts: r.n_parts, workId: r.work_id, model: r.model, reason: r.reason, note: r.note,
  }));
}

/** Groups answers by item: "record_id hash task". */
export function byItem<T extends StoredAnswer>(answers: T[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const a of answers) {
    const k = `${a.recordId} ${a.inputHash} ${a.task}`;
    m.set(k, [...(m.get(k) ?? []), a]);
  }
  return m;
}

export const methodOf = (task: Task) => (task === 'site' ? 'agent_site' : 'agent_direction');

export async function saveAudit(
  db: Sql,
  v: { recordId: string; inputHash: string; task: Task; auditor: string; verdict: 'right' | 'wrong' | 'unsure'; note: string | null; model: string },
): Promise<'saved' | 'exists'> {
  const rows = await db`
    insert into app.loc_audit (record_id, input_hash, task, method, auditor, verdict, note, model)
    values (${v.recordId}, ${v.inputHash}, ${v.task}, ${methodOf(v.task)}, ${v.auditor}, ${v.verdict}, ${v.note}, ${v.model})
    on conflict (record_id, input_hash, task, auditor) do nothing
    returning audit_id`;
  return rows.length ? 'saved' : 'exists';
}

/** Audits on current hashes, one verdict per item (the latest). */
export async function currentAudits(db: Sql, table: string, task: Task): Promise<Map<string, 'right' | 'wrong' | 'unsure'>> {
  const rows = await db<{ record_id: string; input_hash: string; verdict: 'right' | 'wrong' | 'unsure' }[]>`
    select distinct on (u.record_id, u.input_hash) u.record_id, u.input_hash, u.verdict
      from app.loc_audit u
      join ${db(checkTableName(table))} c on c.record_id = u.record_id and c.input_hash = u.input_hash and c.task = u.task
     where u.task = ${task}
     order by u.record_id, u.input_hash, u.created_at desc`;
  return new Map(rows.map((r) => [`${r.record_id} ${r.input_hash} ${task}`, r.verdict]));
}

export async function gateThreshold(db: Sql, method: string): Promise<Record<string, unknown>> {
  const [g] = await db<{ threshold: Record<string, unknown> }[]>`select threshold from app.loc_gate where method = ${method}`;
  if (!g) throw new Error(`no gate ${method} in app.loc_gate`);
  return g.threshold;
}

/** True when the table is a back-test table: a candidates table with a `truth` column. */
export async function isBacktestTable(db: Sql, table: string): Promise<boolean> {
  const t = checkTableName(table);
  const [col] = await db<{ ok: boolean }[]>`
    select exists (select 1 from information_schema.columns
                    where table_schema = ${t.split('.')[0]} and table_name = ${t.split('.')[1]} and column_name = 'truth') as ok`;
  return col.ok;
}

/**
 * The known answers of a back-test table (a candidates table with one more column, `truth` jsonb:
 * `src/lib/loc/decide.ts` BacktestTruth), by "record_id hash task". The truth never goes into a
 * payload, so it never reaches a queue file.
 */
export async function backtestTruth(db: Sql, table: string, task: Task): Promise<Map<string, BacktestTruth>> {
  const t = checkTableName(table);
  if (!(await isBacktestTable(db, t))) throw new Error(`${t} has no truth column: it is not a back-test table`);
  const rows = await db<{ record_id: string; input_hash: string; truth: BacktestTruth | null }[]>`
    select record_id, input_hash, truth from ${db(t)} where task = ${task} and input_hash is not null`;
  return new Map(rows.filter((r) => r.truth).map((r) => [`${r.record_id} ${r.input_hash} ${task}`, r.truth!]));
}
