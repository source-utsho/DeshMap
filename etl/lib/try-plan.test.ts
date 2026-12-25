import { describe, expect, it } from 'vitest';
import { laterEffects, liveWrites, rewriteSchemas, rulesCalled, stepFunctions, tableUses, trySchemas } from './try-plan';

const s = trySchemas('r1');

describe('trySchemas', () => {
  it('names the three private schemas', () => {
    expect(s).toEqual({ pub: 'try_r1_pub', bld: 'try_r1_bld', etl: 'try_r1_etl' });
  });
  it('refuses a tag that is not a plain lower-case word', () => {
    for (const bad of ['', 'R1', 'a-b', '1a', 'pub;drop', 'x'.repeat(30)]) expect(() => trySchemas(bad)).toThrow();
  });
});

describe('rewriteSchemas', () => {
  it('moves pub_next, bld and etl wherever they are named, and leaves pub, src and gz alone', () => {
    const sql = `drop schema if exists bld cascade; create schema bld;
      create table bld.x as select etl.fy(r.d) from pub_next.record r join pub.work w using (work_id) join src.t using (id);
      select to_regclass('pub_next.loc_backtest'), n.nspname = 'etl', gz.feature;`;
    expect(rewriteSchemas(sql, s)).toBe(`drop schema if exists try_r1_bld cascade; create schema try_r1_bld;
      create table try_r1_bld.x as select try_r1_etl.fy(r.d) from try_r1_pub.record r join pub.work w using (work_id) join src.t using (id);
      select to_regclass('try_r1_pub.loc_backtest'), n.nspname = 'try_r1_etl', gz.feature;`);
  });

  it('spells out the psql schema variables of 37_rhd / 37_compound, but not a cast or a longer name', () => {
    expect(rewriteSchemas('delete from :b.record_place; select :pn.work, x::b.y, :bx.z', s)).toBe(
      'delete from try_r1_bld.record_place; select try_r1_pub.work, x::b.y, :bx.z',
    );
  });

  it('does not touch names that only contain the words', () => {
    expect(rewriteSchemas('select bld_x.a, my_etl.b, pub_next_old.c, etl_fixture', s)).toBe('select bld_x.a, my_etl.b, pub_next_old.c, etl_fixture');
  });
});

describe('tableUses', () => {
  const uses = (sql: string) => tableUses([rewriteSchemas(sql, s)], s);

  it('tells a table only read from one changed, and from one the step makes itself (no live copy needed)', () => {
    expect(
      uses(`
        drop table if exists bld.m3_rec;
        create table bld.m3_rec as select * from pub_next.record r join bld.place_up u using (place_id);
        update bld.record_place set precision = 1 from bld.m3_rec m where m.record_id = record_place.record_id;
      `),
    ).toEqual([
      { schema: 'bld', table: 'm3_rec', written: true, made: true },
      { schema: 'bld', table: 'place_up', written: false, made: false },
      { schema: 'bld', table: 'record_place', written: true, made: false },
      { schema: 'pub', table: 'record', written: false, made: false },
    ]);
  });

  it('reads lists of tables in drop, truncate and analyze, and the psql variables', () => {
    const got = uses(`drop table if exists :b.rhd_rec, :b.rhd_place,
        :b.rhd_seg; analyze pub_next.work, pub_next.firm; truncate bld.a, bld.b;`);
    expect(got.filter((u) => u.written).map((u) => `${u.schema}.${u.table}`)).toEqual([
      'bld.a', 'bld.b', 'bld.rhd_place', 'bld.rhd_rec', 'bld.rhd_seg', 'pub.firm', 'pub.work',
    ]);
    expect(got.find((u) => u.table === 'rhd_seg')?.made).toBe(true);
    expect(got.find((u) => u.table === 'work')?.made).toBe(false);
  });

  it('counts every way of changing a table as a write', () => {
    const forms = [
      'insert into bld.t select 1',
      'update only bld.t set a = 1',
      'delete from bld.t',
      'alter table if exists bld.t add column z int',
      'create unique index if not exists t_a on bld.t (a)',
      'create index on only bld.t (a)',
      "comment on table bld.t is 'x'",
      'vacuum analyze bld.t',
      'merge into bld.t using x on true when matched then delete',
      'copy bld.t from stdin',
    ];
    for (const f of forms) expect(uses(`${f};`)).toEqual([{ schema: 'bld', table: 't', written: true, made: false }]);
  });

  it('an upsert\'s "do update set" and a plpgsql "select … into" are not writes of another table', () => {
    expect(uses('insert into bld.t select * from pub_next.record on conflict (id) do update set a = excluded.a;'))
      .toEqual([
        { schema: 'bld', table: 't', written: true, made: false },
        { schema: 'pub', table: 'record', written: false, made: false },
      ]);
    expect(uses('select count(*) into n from bld.t;')).toEqual([{ schema: 'bld', table: 't', written: false, made: false }]);
  });

  it('a psql command line ends a statement, so the drop after it is still the first mention', () => {
    const got = uses(String.raw`\set ON_ERROR_STOP on
\if :{?b}
\else
\set b bld
\endif
drop table if exists :b.rhd_rec;
select to_regclass('src.x') is not null as have \gset
create table :b.rhd_rec as select 1;`);
    expect(got).toEqual([{ schema: 'bld', table: 'rhd_rec', written: true, made: true }]);
  });

  it('a table created "if not exists" may exist already: it is copied, not made', () => {
    expect(uses('create table if not exists bld.t (a int); insert into bld.t values (1);'))
      .toEqual([{ schema: 'bld', table: 't', written: true, made: false }]);
  });

  it('ignores names in comments, and notices names inside strings (to_regclass)', () => {
    expect(uses("-- update bld.gone\nselect to_regclass('pub_next.loc_backtest') is null;"))
      .toEqual([{ schema: 'pub', table: 'loc_backtest', written: false, made: false }]);
  });
});

describe('liveWrites', () => {
  it('finds a write into a live schema the rewrite does not move', () => {
    const sql = rewriteSchemas(`
      create table pub_next.loc_backtest (like pub.loc_backtest including all);
      insert into pub_next.loc_backtest select * from pub.loc_backtest;
      update pub.work set stage = 'x';
      delete from src.egp_tender_lot;
      create index on gz.feature (kind);
      drop schema if exists pub cascade;`, s);
    expect(liveWrites([sql])).toEqual([
      "update pub.work set stage = 'x'",
      'delete from src.egp_tender_lot',
      'create index on gz.feature (kind)',
      'drop schema if exists pub cascade',
    ]);
  });

  it('none in a step that only reads the live schemas', () => {
    expect(liveWrites([rewriteSchemas('create table bld.x as select * from pub.work join src.t using (id) join gz.feature f on true;', s)])).toEqual([]);
  });
});

describe('rulesCalled', () => {
  it('counts a rule file only when the step calls one of its functions', () => {
    const hook = rewriteSchemas('create or replace function etl.apply_site_confirm() returns void as $$ update bld.record_place set x = 1 $$;', s);
    const rules = rewriteSchemas('create or replace function etl.fy(d date) returns text as $$ select 1 $$;', s);
    expect(rulesCalled(rewriteSchemas('select * from etl.apply_site_confirm();', s), [hook, rules], s)).toEqual([hook]);
    expect(rulesCalled(rewriteSchemas('select etl.fy(now()::date);', s), [hook, rules], s)).toEqual([rules]);
    expect(rulesCalled(rewriteSchemas('select 1;', s), [hook, rules], s)).toEqual([]);
  });
});

describe('stepFunctions', () => {
  it('takes each dollar-quoted function of a step whole, and nothing else', () => {
    const sql = `create table bld.a as select 1;
create or replace function etl.read_place() returns void language plpgsql as $f$
begin
  drop table if exists bld.rp_out; -- a ; inside the body
end $f$;
insert into bld.a values (2);
create or replace function etl.firm_key(t text) returns text
language sql immutable parallel safe as $$
  select lower(t)
$$;
select 3;`;
    const got = stepFunctions(sql);
    expect(got).toHaveLength(2);
    expect(got[0]).toMatch(/^create or replace function etl\.read_place\(\)[\s\S]*end \$f\$;$/);
    expect(got[1]).toMatch(/^create or replace function etl\.firm_key\(t text\)[\s\S]*\$\$;$/);
  });
});

describe('laterEffects', () => {
  const target = [`delete from try_r1_bld.record_place where method in ('road_cited');
    insert into try_r1_bld.record_place select * from try_r1_bld.m3_rec;
    drop table if exists try_r1_bld.m3_rec; create table try_r1_bld.m3_rec as select * from try_r1_pub.record;`];
  const later = (step: string, sql: string) => ({ step, texts: [sql] });

  it("undoes a later step's rows with its own delete by method, and says what it cannot undo", () => {
    const got = laterEffects(target, [
      later('37_rhd', `delete from try_r1_bld.record_place where method in ('rhd_package', 'rhd_stretch');
        insert into try_r1_bld.record_place select 1; analyze try_r1_bld.record_place;`),
      later('38_site_confirm', `create or replace function try_r1_etl.f() returns void language plpgsql as $f$
        begin update try_r1_bld.record_place rp set how = '{}' where true; end $f$;`),
      later('39_x', `insert into try_r1_bld.record_place select 2; create index if not exists i on try_r1_pub.record (a);`),
      later('40_y', `delete from try_r1_bld.m3_rec where true; insert into try_r1_bld.other select 1;`),
    ], s);
    expect(got).toEqual([
      { kind: 'undo', table: 'try_r1_bld.record_place', step: '37_rhd', sql: "delete from try_r1_bld.record_place where method in ('rhd_package', 'rhd_stretch')" },
      { kind: 'kept', table: 'try_r1_bld.record_place', step: '38_site_confirm', what: 'changes rows in place' },
      { kind: 'kept', table: 'try_r1_bld.record_place', step: '39_x', what: 'adds rows it does not clear first' },
    ]);
  });

  it('keeps the case of the delete it hands back', () => {
    const got = laterEffects(target, [later('37_c', `DELETE FROM try_r1_bld.record_place WHERE method = 'Compound';`)], s);
    expect(got).toEqual([{ kind: 'undo', table: 'try_r1_bld.record_place', step: '37_c', sql: "DELETE FROM try_r1_bld.record_place WHERE method = 'Compound'" }]);
  });
});

describe('tableUses inside a function body', () => {
  it('reads a drop at the start of a plpgsql body as a drop, so the table is made, not seeded', () => {
    const fn = `create or replace function try_r1_etl.read_place() returns void language plpgsql as $f$
      begin drop table if exists try_r1_bld.rp_run; create table try_r1_bld.rp_run as select 1; end $f$;`;
    expect(tableUses([fn], s)).toEqual([{ schema: 'bld', table: 'rp_run', written: true, made: true }]);
  });
});

describe('liveWrites: DDL, grants and truncate', () => {
  it('refuses each form on a live schema', () => {
    const forms = [
      'truncate pub.record',
      'truncate table src.t, gz.f',
      'drop index if exists pub.record_kind_signed',
      'drop view pub.v',
      'drop materialized view if exists pub.mv',
      'drop sequence src.s',
      'drop function if exists public.dm_norm(text)',
      'create or replace view pub.v as select 1',
      'create materialized view pub.mv as select 1',
      'create sequence pub.s',
      'alter index pub.i rename to j',
      'alter view gz.v rename to w',
      'alter sequence pub.s restart',
      'alter function public.dm_norm(text) owner to x',
      'grant select on pub.record to someone',
      'grant usage on schema pub to someone',
      'grant select on all tables in schema src to someone',
      'revoke all on table app.identity from someone',
    ];
    for (const f of forms) expect(liveWrites([`${f};`]), f).toHaveLength(1);
    expect(liveWrites(['create or replace function public.f(t text) returns text language sql as $$ select t $$;'])).toHaveLength(1);
  });
  it('lets the same forms on the private schemas through', () => {
    expect(
      liveWrites([`truncate try_r1_bld.x; drop index try_r1_bld.i; create view try_r1_etl.v as select 1 from pub.record;
        create or replace function try_r1_etl.f() returns int language sql as $$ select count(*)::int from pub.record $$;
        grant select on try_r1_pub.record to someone; create function pg_temp.n() returns int language sql as $$ select 1 $$;`]),
    ).toEqual([]);
  });
});
