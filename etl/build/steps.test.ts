import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { declaredTable, functionBodies, loadSteps, normalise, renderTable, startPlan, statements, stepEffects, type Step } from './steps';

const here = new URL('.', import.meta.url).pathname;

describe('etl/build/from.sh step table', () => {
  it('says what the step SQL says (else: pnpm exec tsx etl/build/steps.ts, and paste)', () => {
    const { table, starts } = declaredTable(readFileSync(join(here, 'from.sh'), 'utf8'));
    expect(starts.length).toBeGreaterThan(0);
    expect(table).toBe(renderTable(loadSteps(here, join(here, '../../db/migrations')), starts));
  });

  it('`from 36` brings back record_place (and the roads step 36 changes) as they were before step 36', () => {
    const { table } = declaredTable(readFileSync(join(here, 'from.sh'), 'utf8'));
    expect(table).toMatch(/^start 36 keep bld\.record_place pub_next\.road pub_next\.road_unit$/m);
    expect(table).toMatch(/^start 36 copy .*\bpub_next\.record\b/m);
  });
});

describe('reading a step', () => {
  const fns = functionBodies(`
    create or replace function etl.fill(t regclass) returns void language plpgsql as $$
    begin execute format('update %s set x = 1', t); end $$;
    create or replace function etl.helper() returns void language plpgsql as $f$
    begin
      drop table if exists bld.h_out;
      create table bld.h_out as select * from bld.h_in;
    end $f$;`);
  const eff = (sql: string) => stepEffects(sql, fns, ['road_cited', 'compound']);

  it('a table first dropped or created is made; one first read is needed', () => {
    const e = eff(`drop table if exists bld.a; create table bld.a as select * from bld.b join pub_next.record using (id);
                   insert into bld.a select * from bld.a;`);
    expect([...e.makes]).toEqual(['bld.a']);
    expect([...e.needs].sort()).toEqual(['bld.b', 'pub_next.record']);
    expect([...e.changes]).toEqual([]);
  });

  it('a needed table written to is changed, in any form of write', () => {
    for (const w of ['delete from bld.rp where m = 1', 'update bld.rp set m = 2', 'alter table bld.rp add column c int',
                     'truncate bld.rp', 'with x as (select 1) insert into bld.rp select * from x', 'drop table bld.rp'])
      expect([...eff(`select count(*) from bld.rp; ${w};`).changes]).toEqual(['bld.rp']);
    expect([...eff('delete from bld.rp where m = 1;').needs]).toEqual(['bld.rp']);
  });

  it('the psql variables of 37_compound / 37_rhd are the default schemas', () => {
    const e = eff(`delete from :b.record_place where method = 'compound'; create table :b.m10 as select * from :pn.record;`);
    expect([...e.changes]).toEqual(['bld.record_place']);
    expect([...e.needs].sort()).toEqual(['bld.record_place', 'pub_next.record']);
  });

  it('a function the build defines counts as its body; one given a table changes it', () => {
    const e = eff(`select etl.helper(); select etl.fill('pub_next.loc_candidate');`);
    expect([...e.makes]).toEqual(['bld.h_out']);
    expect([...e.needs].sort()).toEqual(['bld.h_in', 'pub_next.loc_candidate']);
    expect([...e.changes]).toEqual(['pub_next.loc_candidate']);
  });

  it('comments, strings and psql commands do not count; a definition is not a use', () => {
    const e = eff(`-- reads bld.x
\\echo bld.y
\\if :have
select 'it''s -- not a comment' from bld.z \\gset
\\endif
create or replace function etl.never() returns void language sql as $$ delete from bld.w $$;`);
    expect([...e.needs]).toEqual(['bld.z']);
    expect(statements(normalise("select ';' from a; select 2")).length).toBe(2);
  });

  it('a gate read by name is that gate; one read by a worked-out name may be any gate', () => {
    expect([...eff(`select * from bld.t where coalesce((select enabled from app.loc_gate where method = 'road_cited'), false);`).outside])
      .toEqual(['gate:road_cited']);
    expect([...eff(`select (select enabled from app.loc_gate where method = t.gate) from bld.t;`).outside]).toEqual(['gate:*']);
    expect([...eff(`select * from src.a, gz.feature, app.loc_answer;`).outside].sort()).toEqual(['app.loc_answer', 'gz', 'src']);
  });
});

describe('startPlan', () => {
  const step = (name: string, e: Partial<Record<'needs' | 'changes' | 'makes', string[]>>): Step => ({
    name,
    effects: { needs: new Set(e.needs), changes: new Set(e.changes), makes: new Set(e.makes), outside: new Set() },
  });
  const steps = [
    step('20_record', { makes: ['pub_next.record'] }),
    step('30_place', { needs: ['pub_next.record'], makes: ['bld.record_place', 'bld.place_up'] }),
    step('36_locate', { needs: ['bld.record_place', 'bld.place_up'], changes: ['bld.record_place'], makes: ['pub_next.loc_candidate', 'bld.m3'] }),
    step('37_agent', { needs: ['bld.record_place', 'pub_next.loc_candidate'], changes: ['bld.record_place', 'pub_next.loc_candidate'] }),
    step('40_work_place', { needs: ['bld.record_place', 'pub_next.record'], makes: ['pub_next.record_place'] }),
  ];

  it('copies what no later step changes, keeps what one does, reuses bld', () => {
    expect(startPlan(steps, '36')).toEqual({ copy: ['pub_next.record'], keep: ['bld.record_place'], reuse: ['bld.place_up'] });
    expect(startPlan(steps, '37')).toEqual({ copy: ['pub_next.record'], keep: ['bld.record_place', 'pub_next.loc_candidate'], reuse: [] });
  });

  it('a pub_next table of an earlier step is part of the result even when no later step reads it', () => {
    expect(startPlan(steps, '40')).toEqual({ copy: ['pub_next.loc_candidate', 'pub_next.record'], keep: [], reuse: ['bld.record_place'] });
  });
});
