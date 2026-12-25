// "About here" markers, read (card AH5; docs/specs/about-here/SPEC.md A1, A8, A11). On the live
// `pub`, read only: nothing while the gate is closed or the table is not built. The rest runs on a
// small made-up `pub` inside a rolled-back transaction of the test database: every state the switch,
// the gate and the table can be in, through the reader and through the tile.

import { afterAll, describe, expect, it } from 'vitest';
import type postgres from 'postgres';
import { testSql } from '@/test/db';
import { readTile, type MvtLayer } from '@/test/mvt';
import { sql, type Sql } from '../db';
import { tileBBox } from '../map/tiers';
import { worksTile } from '../map/server/tiles';
import { aboutSource, getAboutForWork, isMissingTable, NO_ABOUT } from './about';
import { feedClock } from './sections';

const ON = { DESHMAP_ABOUT_HERE: 'on' };
const clock = feedClock();
const test = testSql();
afterAll(async () => {
  await test.end({ timeout: 5 });
  await sql.end({ timeout: 5 });
});

class Rollback extends Error {}

type Gate = 'open' | 'closed' | 'no row' | 'no table';
/** Made-up works in one zoom-12 tile (made-up points): 1 and 2 at P3, 3 a pin, 4 a line on its second place, 5 cancelled. */
async function mock(options: { gate: Gate; table?: boolean; idType?: 'bigint' | 'text' }, run: (db: Sql, tx: postgres.TransactionSql) => Promise<void>): Promise<void> {
  await test
    .begin(async (tx) => {
      await tx`create extension if not exists postgis`;
      await tx`create schema pub`;
      await tx`create table pub.work (work_id bigint primary key, anchor_record_id text, work_type text, fiscal_year text, value_taka numeric)`;
      await tx`create table pub.work_place (work_id bigint, seq smallint, precision smallint, stage text, sort_date date, geom geometry(Geometry, 4326), evidence text, how jsonb, primary key (work_id, seq))`;
      await tx`insert into pub.work select n, 'T-' || n, 'road', '2025-26', 1000 from generate_series(1, 5) n`;
      await tx`insert into pub.work_place (work_id, seq, precision, stage) values (1, 1, 3, 'under_way'), (2, 1, 3, 'overdue'), (3, 1, 3, 'under_way'), (4, 1, 3, 'under_way'), (5, 1, 3, 'cancelled')`;
      await tx`insert into pub.work_place (work_id, seq, precision, stage, geom) values (3, 2, 1, 'under_way', st_point(90.01, 23.01, 4326)),
                 (4, 2, 2, 'under_way', st_makeline(st_point(90.01, 23.01, 4326), st_point(90.02, 23.02, 4326)))`;
      if (options.table !== false) await aboutTable(tx, options.idType ?? 'bigint');
      // (without its guard: opening it by a passing read is migration 300's own test)
      await tx`alter table app.loc_gate disable trigger loc_gate_guard`;
      if (options.gate === 'no row') await tx`delete from app.loc_gate where method = 'agent_site_about'`;
      else await tx`update app.loc_gate set enabled = ${options.gate === 'open'} where method = 'agent_site_about'`;
      if (options.gate === 'no table') await tx`alter table app.loc_gate rename to loc_gate_gone`;
      await run(tx as unknown as Sql, tx);
      throw new Rollback();
    })
    .catch((error: unknown) => {
      if (!(error instanceof Rollback)) throw error;
    });
}

/** As step 65 makes it (PLAN section 3), the columns the site reads and those it must not show. */
async function aboutTable(tx: postgres.TransactionSql, idType: string): Promise<void> {
  await tx.unsafe(`create table pub.work_about (work_id ${idType} not null, part smallint not null, n_parts smallint not null, record_id text, feature_id text, list text, licence text,
                     geom geometry(Point, 4326), how jsonb, primary key (work_id, part))`);
  const how = (name: string) => tx.json({ method: 'agent_site_about', readers: ['reader-label'], feature: { name_en: name, name_bn: null, kind: 'school_primary', union: 'Rampur', union_bn: 'রামপুর', upazila: 'Sadar', village: 'Village', source: 'osm' } });
  const add = (id: number, part: number, n: number, list: string, lon: number, name: string) =>
    tx`insert into pub.work_about values (${id}, ${part}, ${n}, 'T-secret', ${`${list}:secret`}, ${list}, 'lic', st_point(${lon}, 23.005, 4326), ${how(name)})`;
  await add(1, 2, 2, 'osm', 90.006, 'Second School');
  await add(1, 1, 2, 'nsdi', 90.005, 'First School');
  await add(2, 0, 1, 'dghs_loc', 90.007, 'Clinic');
  await add(3, 0, 1, 'osm', 90.008, 'Has A Pin');
  await add(4, 0, 1, 'osm', 90.009, 'Has A Line');
  await add(5, 0, 1, 'osm', 90.01, 'Cancelled');
}

// the zoom-12 tile of 90.0-90.09 E that holds 23.005 N
const [Z, X, Y] = [12, 3072, 1778];
const about = (tile: Uint8Array): MvtLayer | undefined => readTile(tile).find((l) => l.name === 'about');

describe('about here, on the live pub', () => {
  it('gives nothing while the switch is off, and without asking the database', async () => {
    const noDb = (() => {
      throw new Error('asked');
    }) as unknown as Sql;
    for (const env of [{}, { DESHMAP_ABOUT_HERE: 'off' }]) {
      expect(await aboutSource(env, noDb)).toEqual(NO_ABOUT);
      expect(await getAboutForWork('1', env, noDb)).toEqual([]);
    }
  });

  it('gives nothing with the switch on while the gate is closed or the table is not built', async (ctx) => {
    const [gate] = await sql<{ enabled: boolean }[]>`select enabled from app.loc_gate where method = 'agent_site_about'`;
    const [table] = await sql<{ ok: boolean }[]>`select to_regclass('pub.work_about') is not null as ok`;
    const source = await aboutSource(ON);
    if (gate?.enabled && table.ok) {
      expect(source.kind).toBe('table');
      return ctx.skip();
    }
    expect(source).toEqual(NO_ABOUT);
    const [work] = await sql<{ work_id: string }[]>`select work_id from pub.work_place where precision = 3 limit 1`;
    expect(await getAboutForWork(work.work_id, ON)).toEqual([]);
  });
});

describe('about here, on a made-up pub', () => {
  it('a missing table, a missing gate row, a missing gate table and a closed gate are all "none"', async () => {
    for (const state of [{ gate: 'open', table: false }, { gate: 'closed' }, { gate: 'no row' }, { gate: 'no table' }] as const) {
      await mock(state, async (db) => {
        expect(await aboutSource(ON, db), JSON.stringify(state)).toEqual(NO_ABOUT);
        expect(await getAboutForWork('1', ON, db), JSON.stringify(state)).toEqual([]);
        // rows are there, and the tile still has no layer
        expect(about(await worksTile(Z, X, Y, {}, clock, await aboutSource(ON, db), db)), JSON.stringify(state)).toBeUndefined();
      });
    }
  });

  it('is not left at "missing" once a build makes the table', async () => {
    await mock({ gate: 'open', table: false }, async (db, tx) => {
      const before = await aboutSource(ON, db);
      await aboutTable(tx, 'bigint');
      const after = await aboutSource(ON, db);
      expect(after.kind).toBe('table');
      expect(after.tag).not.toBe(before.tag);
      expect(about(await worksTile(Z, X, Y, {}, clock, after, db))?.features.length).toBeGreaterThan(0);
      // a new build's table is another table: its tiles are cut anew
      await tx`drop table pub.work_about`;
      await aboutTable(tx, 'bigint');
      expect((await aboutSource(ON, db)).tag).not.toBe(after.tag);
    });
  });

  it('a table gone after the look is a missing table, which the tile route looks up again', async () => {
    await mock({ gate: 'open' }, async (db, tx) => {
      const seen = await aboutSource(ON, db);
      await tx`drop table pub.work_about`;
      const error = await tx.savepoint((sp) => worksTile(Z, X, Y, {}, clock, seen, sp as unknown as Sql)).catch((e: unknown) => e);
      expect(isMissingTable(error)).toBe(true);
      expect(about(await worksTile(Z, X, Y, {}, clock, await aboutSource(ON, db), db))).toBeUndefined();
    });
    expect(isMissingTable(new Error('other'))).toBe(false);
  });

  for (const idType of ['bigint', 'text'] as const) {
    it(`the tile has the markers of works not drawn exactly, thin, at their own points (work_id ${idType})`, async () => {
      await mock({ gate: 'open', idType }, async (db) => {
        const source = await aboutSource(ON, db);
        const layer = about(await worksTile(Z, X, Y, {}, clock, source, db))!;
        // both parts of work 1, and work 2; not 3 (a pin), 4 (a line) or 5 (cancelled: off by default)
        expect(layer.features.map((f) => f.props)).toEqual([
          { rid: 'T-1', st: 'under_way', wt: 'road', ls: 'nsdi' },
          { rid: 'T-1', st: 'under_way', wt: 'road', ls: 'osm' },
          { rid: 'T-2', st: 'overdue', wt: 'road', ls: 'dghs_loc' },
        ]);
        expect([...layer.keys].sort()).toEqual(['ls', 'rid', 'st', 'wt']);
        const [w, , e] = tileBBox(Z, X, Y);
        layer.features.forEach((f, i) => {
          expect(f.hasId).toBe(false);
          expect(f.type).toBe(1);
          expect(Math.abs(w + (f.start![0] / layer.extent) * (e - w) - [90.005, 90.006, 90.007][i])).toBeLessThan((e - w) / layer.extent);
        });
        // the map's own filters hold for markers
        expect(about(await worksTile(Z, X, Y, { stages: ['overdue'] }, clock, source, db))!.features.map((f) => f.props.rid)).toEqual(['T-2']);
        expect(about(await worksTile(Z, X, Y, { workTypes: ['market_ghat'] }, clock, source, db))).toBeUndefined();
        // from zoom 12 only, and never among the pins
        const [z11, x11, y11] = [11, X >> 1, Y >> 1];
        expect(readTile(await worksTile(z11, x11, y11, {}, clock, source, db)).map((l) => l.name).sort()).toEqual(['pins', 'roads']);
        const pins = readTile(await worksTile(Z, X, Y, {}, clock, source, db)).find((l) => l.name === 'pins')!;
        expect(pins.features.map((f) => f.props.rid)).toEqual(['T-3']);
        // left out, or off: the tile is what it was, byte for byte
        const before = await worksTile(Z, X, Y, {}, clock, undefined, db);
        expect(readTile(before).map((l) => l.name).sort()).toEqual(['pins', 'roads']);
        expect(Buffer.compare(before, await worksTile(Z, X, Y, {}, clock, await aboutSource({}, db), db))).toBe(0);
      });
    });

    it(`the reader gives a work's institutions in order, and nothing that must not show (work_id ${idType})`, async () => {
      await mock({ gate: 'open', idType }, async (db, tx) => {
        const marks = await getAboutForWork('1', ON, db);
        expect(marks).toEqual([
          { part: 1, nParts: 2, list: 'nsdi', licence: 'lic', point: [90.005, 23.005], nameEn: 'First School', nameBn: null, kind: 'school_primary', unionName: 'Rampur', upazilaName: 'Sadar', unionNameBn: 'রামপুর', upazilaNameBn: null },
          { part: 2, nParts: 2, list: 'osm', licence: 'lic', point: [90.006, 23.005], nameEn: 'Second School', nameBn: null, kind: 'school_primary', unionName: 'Rampur', upazilaName: 'Sadar', unionNameBn: 'রামপুর', upazilaNameBn: null },
        ]);
        expect(JSON.stringify(marks)).not.toMatch(/secret|reader-label/);
        expect(await getAboutForWork('3', ON, db)).toEqual([]);
        expect(await getAboutForWork('4', ON, db)).toEqual([]);
        expect(await getAboutForWork('999', ON, db)).toEqual([]);
        // the hourly update gives work 1 a pin: its markers go at once (A8)
        await tx`insert into pub.work_place (work_id, seq, precision, stage, geom) values (1, 2, 1, 'under_way', st_point(90.005, 23.005, 4326))`;
        expect(await getAboutForWork('1', ON, db)).toEqual([]);
        const layer = about(await worksTile(Z, X, Y, {}, clock, await aboutSource(ON, db), db))!;
        expect(layer.features.map((f) => f.props.rid)).toEqual(['T-2']);
        // and closing the gate takes the rest away, with the rows still there
        await tx`update app.loc_gate set enabled = false where method = 'agent_site_about'`;
        expect(await getAboutForWork('2', ON, db)).toEqual([]);
        expect(await aboutSource(ON, db)).toEqual(NO_ABOUT);
      });
    });
  }

  it('a list that never gives a marker shows none, whatever the table holds', async () => {
    await mock({ gate: 'open' }, async (db, tx) => {
      await tx`update pub.work_about set list = 'lged_edu' where work_id = 2`;
      expect(await getAboutForWork('2', ON, db)).toEqual([]);
      expect(about(await worksTile(Z, X, Y, {}, clock, await aboutSource(ON, db), db))!.features.map((f) => f.props.rid)).toEqual(['T-1', 'T-1']);
    });
  });
});
