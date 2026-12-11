// The agent-session path on the test database: the SQL twins of the hash and the decision rule
// (etl/build/loc_agent_rules.sql) against the TypeScript ones, and the store (app.loc_answer,
// app.loc_audit with migrations 300 and 349). Candidates live in a fixture table, loc_fixture.loc_candidate.

import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import type { Sql } from '../db';
import { decide, decideParts } from './decide';
import { candidateIds, inputHash, type CandidateRow, type SitePayload } from './item';
import { byItem, currentAnswers, currentAudits, getCandidate, listCandidates, saveAnswer, saveAudit } from './store';
import { MULTI_PARTS, row, SITE, STRETCH } from './test-fixtures';
import { validateAnswer } from './validate';

const db = testSql() as unknown as Sql;
const T = 'loc_fixture.loc_candidate';
const IDS = ['LT-1', 'LT-2', 'LT-3', 'LT-4'];

const rows: CandidateRow[] = [
  row('LT-1', SITE),
  row('LT-2', MULTI_PARTS[0], 1, 2),
  row('LT-2', MULTI_PARTS[1], 2, 2),
  row('LT-3', STRETCH),
  row('LT-4', { ...SITE, work: { ...SITE.work, title_en: 'Repair of Kharkhari High School' } }),
];

async function insert(r: CandidateRow, hash: string | null = r.inputHash) {
  await db`insert into ${db(T)} (record_id, work_id, task, part, n_parts, priority, payload, input_hash)
           values (${r.recordId}, ${r.workId}, ${r.task}, ${r.part}, ${r.nParts}, ${r.priority}, ${db.json(r.payload as never)}, ${hash})
           on conflict (record_id, task, part) do update set payload = excluded.payload, input_hash = excluded.input_hash`;
}

/** Answers as two readers, through the validator, as pnpm loc:import does. */
async function answer(r: CandidateRow, label: string, pick: (ids: Map<string, string>) => string, reason: string) {
  const ids = r.payload.task === 'site' ? candidateIds(label, r.payload.candidates.map((c) => c.feature_id)) : new Map<string, string>();
  const c = validateAnswer({ record_id: r.recordId, input_hash: r.inputHash, task: r.task, pick: pick(ids), reason, model: 'test' }, await getCandidate(db, T, r.recordId, r.inputHash), label);
  if (!c.ok) throw new Error(JSON.stringify(c.problems));
  return saveAnswer(db, c.answer, label, 'test');
}

const clean = async () => {
  await db`delete from app.loc_audit where record_id = any (${IDS})`;
  await db`delete from app.loc_answer where record_id = any (${IDS})`;
};

beforeAll(async () => {
  await db.unsafe(readFileSync(new URL('../../../etl/build/loc_agent_rules.sql', import.meta.url), 'utf8'));
  await db`create schema if not exists loc_fixture`;
  await db`drop table if exists loc_fixture.loc_candidate`;
  await db`create table loc_fixture.loc_candidate (record_id text not null, work_id text, task text not null, part smallint not null default 0,
             n_parts smallint not null default 1, priority integer not null, payload jsonb not null, input_hash text, primary key (record_id, task, part))`;
  await clean();
  for (const r of rows) await insert(r, null);
});
afterAll(async () => {
  await clean();
  await db`drop schema if exists loc_fixture cascade`;
  await db.end();
});

describe('the SQL twins', () => {
  it('give every item the hash the TypeScript gives it', async () => {
    const [{ n }] = await db<{ n: string }[]>`select etl.loc_hash_candidates(${T}) as n`;
    expect(Number(n)).toBe(rows.length);
    const stored = await db<{ record_id: string; part: number; input_hash: string }[]>`select record_id, part, input_hash from ${db(T)}`;
    for (const r of rows) expect(stored.find((s) => s.record_id === r.recordId && s.part === r.part)?.input_hash, `${r.recordId}/${r.part}`).toBe(r.inputHash);
    // and hashing again changes nothing
    expect(Number((await db<{ n: string }[]>`select etl.loc_hash_candidates(${T}) as n`)[0].n)).toBe(0);
  });

  it('have the version of the sheet', async () => {
    const [{ v }] = await db<{ v: string }[]>`select etl.loc_prompt_version() as v`;
    expect(inputHash('LT-1', 0, SITE, v)).toBe(rows[0].inputHash);
  });
});

describe('answers, decisions and audits', () => {
  it('stores two readers, once each, and lists only what still needs readers', async () => {
    const [site, part1, part2, stretch, other] = rows;
    expect((await listCandidates(db, T, 'site', 10)).map((r) => r.recordId)).toEqual(['LT-1', 'LT-4']);
    expect((await listCandidates(db, T, 'multi', 1)).map((r) => `${r.recordId}/${r.part}`)).toEqual(['LT-2/1', 'LT-2/2']);

    expect(await answer(site, 'q-a', (ids) => ids.get('lged_edu:aa11')!, 'village_matches')).toBe('saved');
    expect(await answer(site, 'q-a', (ids) => ids.get('lged_edu:aa11')!, 'village_matches')).toBe('exists');
    await answer(site, 'q-b', (ids) => ids.get('lged_edu:aa11')!, 'two_sources_agree');
    await answer(part1, 'q-a', (ids) => ids.get('osm:n100')!, 'name_and_type_match');
    await answer(part1, 'q-b', (ids) => ids.get('osm:n100')!, 'only_candidate_in_union');
    await answer(part2, 'q-a', (ids) => ids.get('osm:n200')!, 'name_and_type_match');
    // part 2 has one reader so far (with one exact candidate, no 'none' reason would pass the checks)
    // the stretch: both put chainage 0 at the end meeting the Upazila Road (the line's end), each in its own file's words
    const { startIsEnd1 } = await import('./item');
    for (const label of ['q-a', 'q-b']) await answer(stretch, label, () => (startIsEnd1(label, 'LT-3') ? 'end2' : 'end1'), 'meets_higher_class_road');
    await answer(other, 'q-a', () => 'multi_site', 'several_sites').catch((e) => expect(String(e)).toMatch(/names one institution/));
    await answer(other, 'q-a', () => 'none', 'type_mismatch');
    await answer(other, 'q-b', () => 'none', 'type_mismatch');

    expect((await listCandidates(db, T, 'site', 10)).map((r) => r.recordId)).toEqual([]);
    const stored = await db<{ pick: string; feature_id: string | null }[]>`select pick, feature_id from app.loc_answer where record_id = 'LT-3'`;
    expect(stored.map((s) => s.pick)).toEqual(['end2', 'end2']); // stored as the line's end, whatever each file called it
  });

  it('decides the same in TypeScript and in SQL', async () => {
    const ts = [...byItem(await currentAnswers(db, T))].map(([, a]) => ({ a, d: decide(a) }));
    const sql = await db<{ record_id: string; part: number; status: string; feature_id: string | null; end_pick: string | null }[]>`
      select record_id, part, status, feature_id, end_pick from etl.loc_decisions(${T}) order by record_id, part`;
    const tsRows = ts.map(({ a, d }) => ({
      record_id: a[0].recordId, part: (a[0] as { part: number }).part, status: d.status,
      feature_id: d.status === 'accepted' ? d.featureId : null, end_pick: d.status === 'accepted' ? d.end : null,
    })).sort((x, y) => `${x.record_id}/${x.part}`.localeCompare(`${y.record_id}/${y.part}`));
    expect(sql).toEqual(tsRows);
    expect(sql.map((r) => `${r.record_id}/${r.part} ${r.status}`)).toEqual([
      'LT-1/0 accepted', 'LT-2/1 accepted', 'LT-2/2 waiting', 'LT-3/0 accepted', 'LT-4/0 agreed_no_site',
    ]);
  });

  it('places a multi-site work only when every part is agreed', async () => {
    const parts = (await db<{ record_id: string }[]>`select record_id from etl.loc_site_placements(${T})`).map((r) => r.record_id);
    expect(parts).toEqual(['LT-1']);
    const lt2 = [...byItem(await currentAnswers(db, T))].filter(([k]) => k.startsWith('LT-2 ')).map(([, a]) => ({ part: (a[0] as { part: number }).part, decision: decide(a) }));
    expect(decideParts(lt2, 2)).toEqual({ status: 'not_placed', why: 'part_not_accepted' });
    const dirs = await db<{ road_code: string; start_end: number }[]>`select road_code, start_end from etl.loc_agent_directions(${T})`;
    expect(dirs).toEqual([{ road_code: '152334057', start_end: -1 }]);
  });

  it('makes old answers stale when a new candidate appears, and asks again', async () => {
    const p = rows[0].payload as SitePayload;
    const grown = row('LT-1', { ...p, candidates: [...p.candidates, { ...p.candidates[0], feature_id: 'osm:n9', names: ['Kharkhari High School'] }] });
    await insert(grown);
    expect(grown.inputHash).not.toBe(rows[0].inputHash);
    expect((await currentAnswers(db, T)).filter((a) => a.recordId === 'LT-1')).toEqual([]);
    expect((await listCandidates(db, T, 'site', 10)).map((r) => r.recordId)).toEqual(['LT-1']);
    expect(validateAnswer({ record_id: 'LT-1', input_hash: rows[0].inputHash, task: 'site', pick: 'none', reason: 'names_differ', model: 't' },
      await getCandidate(db, T, 'LT-1', rows[0].inputHash), 'q-a').ok).toBe(false);
    await insert(rows[0]);
  });

  it('keeps audits per item and auditor, on current hashes only', async () => {
    const v = { recordId: 'LT-1', inputHash: rows[0].inputHash, task: 'site' as const, auditor: 'audit-1', verdict: 'right' as const, note: null, model: 'test' };
    expect(await saveAudit(db, v)).toBe('saved');
    expect(await saveAudit(db, v)).toBe('exists');
    const [{ method }] = await db<{ method: string }[]>`select method from app.loc_audit where record_id = 'LT-1'`;
    expect(method).toBe('agent_site');
    expect([...(await currentAudits(db, T, 'site'))]).toEqual([[`LT-1 ${rows[0].inputHash} site`, 'right']]);
  });

  it('accepts the reason several_sites (migration 349) and still refuses unknown reasons', async () => {
    const base = { record_id: 'LT-4', input_hash: rows[4].inputHash, task: 'site', model: 't', prompt_version: 'dm-loc-2' };
    await db`insert into app.loc_answer ${db({ ...base, session_label: 'q-c', pick: 'multi_site', reason: 'several_sites' })}`;
    await expect(db`insert into app.loc_answer ${db({ ...base, session_label: 'q-d', pick: 'none', reason: 'looks_right' })}`).rejects.toThrow(/loc_answer_reason_check/);
  });
});
