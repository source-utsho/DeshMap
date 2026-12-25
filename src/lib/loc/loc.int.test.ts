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
import { LOC_PROMPT_VERSION } from './prompt';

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

    expect(await answer(site, 'q-a', (ids) => ids.get('nsdi:aa11')!, 'village_matches')).toBe('saved');
    expect(await answer(site, 'q-a', (ids) => ids.get('nsdi:aa11')!, 'village_matches')).toBe('exists');
    await answer(site, 'q-b', (ids) => ids.get('nsdi:aa11')!, 'two_sources_agree');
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
    const base = { record_id: 'LT-4', input_hash: rows[4].inputHash, task: 'site', model: 't', prompt_version: LOC_PROMPT_VERSION };
    await db`insert into app.loc_answer ${db({ ...base, session_label: 'q-c', pick: 'multi_site', reason: 'several_sites' })}`;
    await expect(db`insert into app.loc_answer ${db({ ...base, session_label: 'q-d', pick: 'none', reason: 'looks_right' })}`).rejects.toThrow(/loc_answer_reason_check/);
  });
});

// Step 37 on mock pub_next / bld / gz tables, inside one transaction that is rolled back (the test
// database has no build schemas; nothing is left behind, and nobody else sees the open gate).
describe('step 37 (37_loc_agent.sql)', () => {
  const step37 = readFileSync(new URL('../../../etl/build/37_loc_agent.sql', import.meta.url), 'utf8')
    .split('\n').filter((l) => !l.startsWith('\\')).join('\n');
  class Rollback extends Error {}

  /** Runs step 37 with the gate open or closed; returns the agent rows it made. */
  async function runStep37(gateOpen: boolean) {
    let out: { record_id: string; feature_id: string; place_id: string }[] = [];
    await db.begin(async (tx) => {
      await tx`create extension if not exists postgis`;
      await tx`create schema pub_next`;
      await tx`create schema bld`;
      await tx`create schema gz`;
      // a 1 km square union Rampur and its neighbour Kashipur east of it, in one upazila (about 111 m per 0.001 degree)
      await tx`create table pub_next.place (place_id text primary key, tier text, geom geometry)`;
      await tx`insert into pub_next.place values
        ('u-rampur', 'union', st_makeenvelope(90.000, 23.000, 90.010, 23.010, 4326)),
        ('u-kashipur', 'union', st_makeenvelope(90.010, 23.000, 90.020, 23.010, 4326)),
        ('z-sadar', 'upazila', st_makeenvelope(89.900, 22.900, 90.100, 23.100, 4326))`;
      await tx`create table bld.place_up (place_id text primary key, tier text, union_id text, upazila_id text, district_id text)`;
      await tx`insert into bld.place_up values ('u-rampur', 'union', 'u-rampur', 'z-sadar', 'd-x'), ('u-kashipur', 'union', 'u-kashipur', 'z-sadar', 'd-x'),
                                                 ('z-sadar', 'upazila', null, 'z-sadar', 'd-x')`;
      await tx`create table bld.record_place (record_id text, precision smallint, place_id text, geom geometry, evidence text, confidence text, source text,
                 differs_from_office boolean, office_district_id text, method text, feature_id text, licence text, role text, how jsonb)`;
      // LS-1..LS-3, LS-5 and LS-7..LS-11 name union Rampur (P3); LS-4 names Kashipur; LS-6 is placed at the upazila only (P4)
      await tx`insert into bld.record_place (record_id, precision, place_id, office_district_id) values
        ('LS-1', 3, 'u-rampur', 'd-x'), ('LS-2', 3, 'u-rampur', 'd-x'), ('LS-3', 3, 'u-rampur', 'd-x'), ('LS-4', 3, 'u-kashipur', 'd-x'),
        ('LS-5', 3, 'u-rampur', 'd-x'), ('LS-5', 4, 'z-sadar', 'd-x'), ('LS-6', 4, 'z-sadar', 'd-x'),
        ('LS-7', 3, 'u-rampur', 'd-x'), ('LS-8', 3, 'u-rampur', 'd-x'), ('LS-9', 3, 'u-rampur', 'd-x'),
        ('LS-10', 3, 'u-rampur', 'd-x'), ('LS-11', 3, 'u-rampur', 'd-x')`;
      await tx`create table gz.source (source_id text primary key, licence text, title text)`;
      await tx`insert into gz.source values ('osm', 'ODbL-1.0', 'OpenStreetMap'), ('lged_edu', 'unknown', 'LGED education facilities')`;
      await tx`create table gz.feature (feature_id text primary key, site_ok boolean, pt geometry, flags text[], union_id text, upazila_id text,
                 district_id text, name_en text, name_bn text, kind text, source_id text, ext_ids jsonb)`;
      // three of LGED's survey points (one of it, two copied into OpenStreetMap), unflagged, inside Rampur; a bazar in Rampur
      await tx`insert into gz.feature values
        ('osm:in', true, st_point(90.005, 23.005, 4326), '{}', 'u-rampur', 'z-sadar', 'd-x', 'In School', null, 'school_secondary', 'osm', null),
        ('osm:near', true, st_point(90.025, 23.005, 4326), '{}', null, 'z-sadar', 'd-x', 'Near School', null, 'school_secondary', 'osm', null),
        ('osm:far', true, st_point(90.060, 23.005, 4326), '{}', null, 'z-sadar', 'd-x', 'Far School', null, 'school_secondary', 'osm', null),
        ('osm:shared', true, st_point(90.009, 23.005, 4326), '{}', 'u-rampur', 'z-sadar', 'd-x', 'Shared School', null, 'school_secondary', 'osm', null),
        ('lged_edu:in', true, st_point(90.004, 23.004, 4326), '{}', 'u-rampur', 'z-sadar', 'd-x', 'Survey School', null, 'school_secondary', 'lged_edu', null),
        ('osm:lged', true, st_point(90.003, 23.003, 4326), '{}', 'u-rampur', 'z-sadar', 'd-x', 'Copied School', null, 'school_secondary', 'osm', '{"source": "LGED"}'),
        ('osm:lgedname', true, st_point(90.002, 23.002, 4326), '{}', 'u-rampur', 'z-sadar', 'd-x', 'Named School', null, 'school_secondary', 'osm', '{"source_name": "LGED school survey"}'),
        ('osm:bazar', true, st_point(90.006, 23.006, 4326), '{}', 'u-rampur', 'z-sadar', 'd-x', 'Rampur Bazar', null, 'market', 'osm', null)`;
      // the candidates' table is made by step 37 itself; fill it the way step 36 would, then let 37 hash it
      await tx.unsafe(step37.slice(0, step37.indexOf('select etl.loc_hash_candidates')));
      // LS-10 and LS-11 pick the same bazar: a river-bank protection work names it as a landmark, a shed is built in it
      const bankWork = 'Temporary Protective work along the R/B of Kalipur River from km. 72.650 to km. 72.950 at Rampur Bazar';
      const picks: [string, string, string?][] = [['LS-1', 'osm:in'], ['LS-2', 'osm:near'], ['LS-3', 'osm:far'], ['LS-4', 'osm:shared'], ['LS-5', 'osm:shared'], ['LS-6', 'osm:far'],
        ['LS-7', 'lged_edu:in'], ['LS-8', 'osm:lged'], ['LS-9', 'osm:lgedname'], ['LS-10', 'osm:bazar', bankWork], ['LS-11', 'osm:bazar', 'Construction of Market Shed at Rampur Bazar']];
      for (const [id, f, title] of picks) {
        const work = title ? { ...SITE.work, title_en: title, title_bn: null } : SITE.work;
        const payload = { ...SITE, work, candidates: [{ ...SITE.candidates[0], feature_id: f }] };
        const h = inputHash(id, 0, payload);
        await tx`insert into pub_next.loc_candidate (record_id, work_id, task, part, n_parts, priority, payload)
                 values (${id}, ${id}, 'site', 0, 1, 1, ${tx.json(payload as never)})`;
        for (const label of ['s-a', 's-b']) {
          await tx`insert into app.loc_answer (record_id, input_hash, task, session_label, pick, feature_id, reason, model, prompt_version)
                   values (${id}, ${h}, 'site', ${label}, 'c123', ${f}, 'name_and_type_match', 'test', ${LOC_PROMPT_VERSION})`;
        }
      }
      if (gateOpen) {
        const [e] = await tx<{ eval_id: string }[]>`insert into app.loc_gate_eval (method, test_set, n_eval, n_hit, passed, note)
                     values ('agent_site', 'loc.int.test', 1, 1, true, 'test only, rolled back') returning eval_id`;
        await tx`update app.loc_gate set enabled = true, last_eval_id = ${e.eval_id}, changed_by = 'loc.int.test' where method = 'agent_site'`;
      }
      await tx.unsafe(step37);
      out = await tx`select record_id, feature_id, place_id from bld.record_place where method = 'agent_site' order by record_id`;
      throw new Rollback();
    }).catch((e) => {
      if (!(e instanceof Rollback)) throw e;
    });
    return out;
  }

  it('adds no row while the gate agent_site is off', async () => {
    expect(await runStep37(false)).toEqual([]);
  });

  it('places only inside the record\'s best place, union + 2 km, and never one feature for two different places', async () => {
    expect(await runStep37(true)).toEqual([
      // LS-1: inside its union
      { record_id: 'LS-1', feature_id: 'osm:in', place_id: 'u-rampur' },
      // LS-11 (sorted as text): the market shed is at the bazar
      { record_id: 'LS-11', feature_id: 'osm:bazar', place_id: 'u-rampur' },
      // LS-2: about 1.5 km outside Rampur's outline, inside the 2 km search area: placed (at the upazila, as the feature lies in no union)
      { record_id: 'LS-2', feature_id: 'osm:near', place_id: 'z-sadar' },
      // LS-3 (about 5 km outside Rampur, in the same upazila) was placed before the independent check of L4; now it is not.
      // LS-4 and LS-5 agreed on one feature but name Kashipur and Rampur: shared_point, neither placed.
      // LS-6 is placed at the upazila only: a feature in that upazila stands
      { record_id: 'LS-6', feature_id: 'osm:far', place_id: 'z-sadar' },
      // LS-7..LS-9, agreed by two readers on LGED survey points (written straight to app.loc_answer,
      // past validate.ts): never a row, by the source or by the source tags of the OSM copy
      // LS-10: the bazar is only a landmark of the river-bank work (etl.loc_landmark_only): no row
    ]);
    // nothing was left behind
    const [{ n }] = await db<{ n: number }[]>`select count(*)::int as n from pg_namespace where nspname in ('pub_next', 'bld', 'gz')`;
    expect(n).toBe(0);
    const [g] = await db<{ enabled: boolean }[]>`select enabled from app.loc_gate where method = 'agent_site'`;
    expect(g.enabled).toBe(false);
  });
});
