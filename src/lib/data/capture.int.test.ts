// The capture session's reads of the live `pub` (read-only): the near tile, the Find it list and the
// road tile. The road links' rules are checked on deshmap_test, on tables made inside a transaction
// that is rolled back (live pub may not have pub.work_road yet, and its gate is closed).

import { afterAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import { sql, type Sql } from '../db';
import { CAMERA_STAGES, FIND_IT_ORDER } from '../map/camera-tile';
import { getMapData } from '../map/server/data';
import { captureWork, findItWorks, nearTile, ROAD_LINKS_MAX, roadLinks, roadNamedOpen, roadsCacheControl, roadTile } from './capture';
import { feedClock } from './sections';
import { OPEN_REPORTS_PER_ROAD } from '../contrib/open-report';

describe('nearTile', () => {
  it('lists works with a pin or line in one zoom-12 tile, each site with its key and shape', async () => {
    // Savar (Dhaka): the tile of 90.2816 E, 23.7668 N
    const works = await nearTile(3075, 1769);
    expect(works.length).toBeGreaterThan(5);
    const pinned = works.find((w) => w.rid === 'C-410849');
    expect(pinned?.sites).toContainEqual({ key: 'typed:90281600:23766757', pin: [90.2816, 23.766757] });
    for (const w of works) {
      expect(w.sites.length).toBeGreaterThan(0);
      for (const s of w.sites) {
        expect(s.key).toMatch(/^[a-z][a-z0-9_]*:\S+$/);
        if ('line' in s) expect(s.line.length).toBeGreaterThan(0);
      }
    }
  });
  it('gives the source’s own titles only when they are asked for (while people’s posts are on)', async () => {
    const [plain, titled] = [await nearTile(3075, 1769), await nearTile(3075, 1769, { titles: true })];
    expect(plain.filter((w) => 'title' in w)).toEqual([]);
    expect(titled.map((w) => ({ ...w, title: undefined }))).toEqual(plain);
    const [record] = await sql<{ title: string }[]>`select title_en as title from pub.work where anchor_record_id = 'C-410849'`;
    expect(titled.find((w) => w.rid === 'C-410849')?.title).toContain(record.title.trim().slice(0, 20));
  });
  it('leaves out cancelled works, as the camera does', async () => {
    // A tile with two cancelled works that have an exact site (19 Dec 2026: 36 in the country).
    const [x, y] = [3062, 1780];
    const [had] = await sql<{ n: number }[]>`
      select count(distinct w.work_id)::int as n
        from pub.work_place wp join pub.work w on w.work_id = wp.work_id
       where w.stage = 'cancelled' and wp.precision <= 2
         and st_intersects(wp.geom, st_transform(st_tileenvelope(12, ${x}, ${y}), 4326))`;
    expect(had.n).toBeGreaterThan(0);
    const works = await nearTile(x, y);
    expect(works.length).toBeGreaterThan(0);
    expect(works.filter((w) => w.stage === 'cancelled')).toEqual([]);
  });
});

describe('findItWorks', () => {
  it('gives the chip’s works of a union: no pin or line, not purchases, any stage but cancelled', async () => {
    const [place] = await findItWorks(['UN-3369']);
    expect(place.place.placeId).toBe('UN-3369');
    expect(place.items.length).toBeGreaterThan(0);
    const ids = place.items.map((c) => c.workId);
    const rows = await sql<{ best_precision: number; site_kind: string | null }[]>`select best_precision, site_kind from pub.work where work_id = any(${ids}::bigint[])`;
    for (const r of rows) {
      expect(r.best_precision).toBeGreaterThan(2);
      expect(r.site_kind).not.toBe('purchase');
    }
    expect(place.total).toBeGreaterThanOrEqual(place.items.length);
    // Any stage but cancelled, the works now first; the same number as the chip's "Find it".
    for (const c of place.items) expect(FIND_IT_ORDER).toContain(c.stage);
    const order = place.items.map((c) => FIND_IT_ORDER.indexOf(c.stage));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    const data = await getMapData();
    const findIt = await data.counts({ stages: [...CAMERA_STAGES] }, feedClock());
    const i = data.places.findIndex((p) => p.id === 'UN-3369');
    expect(place.total).toBe(findIt.n[i] - findIt.settled[i]);
  });
  it('ignores places that are not unions or pourashavas', async () => {
    expect(await findItWorks(['U-153'])).toEqual([]);
  });
});

describe('captureWork', () => {
  it('gives a pinned work its site, a work with no site none', async () => {
    expect((await captureWork('C-410849'))?.sites.map((s) => s.key)).toContain('typed:90281600:23766757');
    const unplaced = await captureWork('C-2721867');
    expect(unplaced?.sites).toEqual([]);
    expect(unplaced?.purchase).toBe(false);
  });
});

// Patgram (Lalmonirhat): the tile of 89.0689 E, 26.3708 N, on Patgram GC-Ververirhat Via Munshirhat.
const PATGRAM: [number, number] = [3061, 1736];
const tileBox = (x: number, y: number) => {
  const lng = (i: number) => (i / 4096) * 360 - 180;
  const lat = (j: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * j) / 4096))) * 180) / Math.PI;
  return { w: lng(x), e: lng(x + 1), n: lat(y), s: lat(y + 1) };
};

describe('roadTile', () => {
  it('sends every LGED road of the tile, clipped to it, each road once', async () => {
    const roads = await roadTile(...PATGRAM, { links: false });
    expect(roads.length).toBeGreaterThan(10);
    expect(new Set(roads.map((r) => r.code)).size).toBe(roads.length);
    expect(roads.find((r) => r.code === '152703068')?.name).toMatch(/Munshirhat/);
    // (card RD1: never an uncoded unit's lged2014: key)
    for (const r of roads) expect(r.code).toMatch(/^\d{9}$/);
    const box = tileBox(...PATGRAM);
    const slack = 1e-5;
    for (const r of roads) {
      expect(r.line.length).toBeGreaterThan(0);
      for (const part of r.line) {
        expect(part.length).toBeGreaterThanOrEqual(2);
        for (const [lng, lat] of part) {
          expect(lng).toBeGreaterThanOrEqual(box.w - slack);
          expect(lng).toBeLessThanOrEqual(box.e + slack);
          expect(lat).toBeGreaterThanOrEqual(box.s - slack);
          expect(lat).toBeLessThanOrEqual(box.n + slack);
        }
      }
      expect(r.links).toEqual([]);
      expect(r.total).toBe(0);
      // Approved open reports ride along whatever the gate (src/lib/contrib/open-report.int.test.ts has their life).
      expect(r.reports.length).toBeLessThanOrEqual(OPEN_REPORTS_PER_ROAD);
      expect(r.reportsTotal).toBeGreaterThanOrEqual(r.reports.length);
    }
  });

  it('serves no links while the gate road_named is closed', async () => {
    if (await roadNamedOpen()) return; // opened by its own card, with its eval
    const roads = await roadTile(...PATGRAM);
    expect(roads.length).toBeGreaterThan(10);
    expect(roads.every((r) => r.links.length === 0 && r.total === 0)).toBe(true);
  });

  it('with links asked for: the works naming each road, or none while pub.work_road is not built', async () => {
    const [have] = await sql<{ ok: boolean }[]>`select to_regclass('pub.work_road') is not null as ok`;
    const roads = await roadTile(...PATGRAM, { links: true });
    if (!have.ok) {
      expect(roads.every((r) => r.links.length === 0)).toBe(true);
      return;
    }
    for (const r of roads) {
      expect(r.links.length).toBeLessThanOrEqual(ROAD_LINKS_MAX);
      expect(r.total).toBeGreaterThanOrEqual(r.links.length);
      for (const l of r.links) {
        expect(FIND_IT_ORDER).toContain(l.stage);
        expect(l.rid).toMatch(/^[A-Z]+-\S+$/);
      }
    }
  });
});

describe('roadsCacheControl', () => {
  it('keeps a tile five minutes while its links are sent (the gate can be closed in a hurry), an hour while not', () => {
    expect(roadsCacheControl(true)).toBe('private, max-age=300');
    expect(roadsCacheControl(false)).toBe('private, max-age=3600');
  });
});

describe('roadLinks', () => {
  const db = testSql() as unknown as Sql;
  afterAll(async () => {
    await (db as unknown as { end: () => Promise<void> }).end();
  });
  const NOW = new Date('2026-12-20T06:00:00Z');
  const Rollback = class extends Error {};

  /** Runs `body` on throwaway pub tables in deshmap_test; everything is rolled back. */
  async function onFixture<T>(body: (tx: Sql) => Promise<T>): Promise<T> {
    let out: T | undefined;
    await db
      .begin(async (tx) => {
        const t = tx as unknown as Sql;
        await t`create schema pub`;
        await t`create table pub.work (work_id int primary key, anchor_record_id text, headline_bn text, headline_en text, work_type text, best_precision int, site_kind text)`;
        await t`create table pub.work_place (work_id int, seq int, stage text, sort_date date)`;
        await t`create table pub.work_road (record_id text, work_id int, road_code text, ends int, n_roads int, basis text)`;
        const work = async (id: number, stage: string, date: string, links: [string, number, string?][], extra: { precision?: number; kind?: string } = {}) => {
          await t`insert into pub.work values (${id}, ${`C-${id}`}, ${`কাজ ${id}`}, ${`Work ${id}`}, 'road', ${extra.precision ?? 6}, ${extra.kind ?? 'site'})`;
          await t`insert into pub.work_place values (${id}, 1, ${stage}, ${date}::date)`;
          for (const [code, ends, basis = 'named'] of links) await t`insert into pub.work_road values (${`C-${id}`}, ${id}, ${code}, ${ends}, ${links.length}, ${basis})`;
        };
        await work(1, 'under_way', '2026-03-01', [['A', 2]]);
        await work(2, 'under_way', '2026-05-01', [['A', 2], ['B', 1]]); // under A only: most ends
        await work(3, 'planned', '2026-01-01', [['A', 2], ['B', 2]]); // a tie: under neither
        await work(4, 'under_way', '2026-01-01', [['A', 2]], { precision: 2 }); // drawn: in the near tile
        await work(5, 'cancelled', '2026-01-01', [['A', 2]]);
        await work(6, 'under_way', '2026-01-01', [['A', 2]], { kind: 'purchase' });
        await work(7, 'tender_open', '2026-12-01', [['A', 2]]); // closed already
        await work(8, 'tender_open', '2026-12-28', [['A', 2]]);
        await work(9, 'under_way', '2026-01-01', [['A', 2, 'mapped']]);
        await work(10, 'planned', '2026-02-01', [['B', 2]]);
        for (let i = 11; i <= 17; i++) await work(i, 'completed', `2025-0${i - 10}-01`, [['A', 1]]);
        out = await body(t);
        throw new Rollback();
      })
      .catch((e: unknown) => {
        if (!(e instanceof Rollback)) throw e;
      });
    return out as T;
  }

  it('lists each work under the road it names best, Find it order then newest, capped, with the total', async () => {
    const links = await onFixture((tx) => roadLinks(['A', 'B'], { db: tx, now: NOW }));
    const a = links.get('A');
    expect(a?.total).toBe(10);
    expect(a?.links.map((l) => l.rid)).toEqual(['C-8', 'C-2', 'C-1', 'C-17', 'C-16', 'C-15', 'C-14', 'C-13'].slice(0, ROAD_LINKS_MAX));
    expect(a?.links[0]).toEqual({ rid: 'C-8', headlineBn: 'কাজ 8', headlineEn: 'Work 8', stage: 'tender_open', workType: 'road', date: '2026-12-28' });
    expect(links.get('B')).toEqual({ total: 1, links: [expect.objectContaining({ rid: 'C-10', stage: 'planned' })] });
  });

  it('judges the best road over all a work names, not only the roads asked for', async () => {
    const links = await onFixture((tx) => roadLinks(['B'], { db: tx, now: NOW }));
    expect(links.get('B')?.links.map((l) => l.rid)).toEqual(['C-10']);
  });

  it('is empty while pub.work_road does not exist, and for no roads', async () => {
    expect((await roadLinks(['A'], { db, now: NOW })).size).toBe(0);
    expect((await roadLinks([], { db, now: NOW })).size).toBe(0);
  });

  it('reads the gate: closed in deshmap_test', async () => {
    expect(await roadNamedOpen(db)).toBe(false);
  });
});
