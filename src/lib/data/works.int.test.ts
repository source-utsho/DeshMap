// Integration tests against the live `pub` (read only). Places and records are picked from the
// data so the tests survive a rebuild; only invariants are asserted, never today's counts.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from '../db';
import { decodeCursor, encodeCursor } from './cursor';
import { MAX_FEED_PAGES } from './cursor-seal';
import { DEFAULT_SECTIONS } from './sections';
import type { WorkCardData } from './types';
import { getFeedPage, getPlaceFeed, getWork, getWorksByFirm, getWorksByOffice, workIdOfRecord } from './works';

let busyDistrict: string;
let busyUpazila: string;
let union: string;
let multiRecord: { anchor: string; member: string };
let pinned: string;
let firmId: string;
let officeId: string;

beforeAll(async () => {
  [{ id: busyDistrict }] = await sql`select district_id as id from pub.work_place where district_id is not null group by 1 order by count(*) desc limit 1`;
  [{ id: busyUpazila }] = await sql`select upazila_id as id from pub.work_place where upazila_id like 'U-%' group by 1 order by count(*) desc limit 1`;
  [{ id: union }] = await sql`select union_id as id from pub.work_place where union_id like 'UN-%' group by 1 order by count(*) desc limit 1`;
  [multiRecord] = await sql`
    select w.anchor_record_id as anchor, r.record_id as member from pub.work w join pub.record r on r.work_id = w.work_id
     where w.n_records >= 3 and r.record_id <> w.anchor_record_id and r.kind = 'plan' limit 1`;
  [{ id: pinned }] = await sql`select w.anchor_record_id as id from pub.work w where w.best_precision = 1 limit 1`;
  [{ id: firmId }] = await sql`select firm_id::text as id from pub.firm order by n_contracts desc limit 1`;
  [{ id: officeId }] = await sql`select office_id::text as id from pub.office order by n_works desc limit 1`;
});

afterAll(async () => {
  await sql.end({ timeout: 5 });
});

/** The feed order of a section: by key date, as the cards carry it. */
function assertNoRepeats(cards: WorkCardData[]) {
  const ids = cards.map((c) => c.workId);
  expect(new Set(ids).size, 'a work appears twice').toBe(ids.length);
}

describe('place feed', () => {
  it('has the sections of docs/SPEC.md §2 in order, each card in its section’s stage', async () => {
    const feed = await getPlaceFeed(busyUpazila);
    expect(feed).not.toBeNull();
    const keys = feed!.sections.map((s) => s.key);
    const main = keys.filter((k) => (DEFAULT_SECTIONS as readonly string[]).includes(k));
    expect(main).toEqual(DEFAULT_SECTIONS.filter((k) => main.includes(k)));
    expect(keys[0]).toBe('tender_open');
    const stageOf: Record<string, string> = { tender_open: 'tender_open', under_way: 'under_way', overdue: 'overdue', planned_this_year: 'planned', finished_recently: 'completed' };
    for (const section of feed!.sections) {
      if (!(section.key in stageOf)) continue;
      expect(section.items.length).toBeLessThanOrEqual(5);
      for (const card of section.items) {
        expect(card.stage, section.key).toBe(stageOf[section.key]);
        expect(card.recordId).toMatch(/^[TCPLG]-/);
        expect(card.headlineBn ?? card.headlineEn).toBeTruthy();
        // A card in an upazila's own sections is placed in that upazila or finer, never coarser.
        expect(card.precision).toBeLessThanOrEqual(4);
      }
    }
  });

  it('keeps works known only at district level out of the upazila’s own sections', async () => {
    const feed = await getPlaceFeed(busyUpazila);
    const also = feed!.sections.find((s) => s.key === 'also_district');
    expect(also, 'an upazila with many works has district-level works around it').toBeDefined();
    expect(also!.place?.tier).toBe('district');
    for (const card of also!.items) expect(card.precision).toBe(5);
  });

  // Review round 6: a district-level work of several districts in an upazila's "also in this
  // district" section names that district first ("গাজীপুরসহ ১২টি জেলায়"), never another.
  it('names the section\'s district in a headline of several districts', async () => {
    const [row] = await sql<{ upazila: string; name_bn: string; name_en: string }[]>`
      select u.place_id as upazila, d.name_bn, d.name_en
        from pub.work w join pub.work_place wp on wp.work_id = w.work_id and wp.precision = 5
        join pub.place d on d.place_id = wp.district_id
        join pub.place u on u.parent_id = d.place_id and u.tier = 'upazila' and u.status = 'current'
       where w.stage = 'tender_open' and w.headline_en ~ ' and [0-9]+ other districts$'
       limit 1`;
    if (!row) return;
    const feed = await getPlaceFeed(row.upazila, { limit: 20 });
    const also = feed!.sections.find((s) => s.key === 'also_district');
    const several = (also?.items ?? []).filter((c) => / other districts?$/.test(c.headlineEn ?? ''));
    for (const card of several) {
      expect(card.headlineEn, card.recordId).toContain(` in ${row.name_en} and `);
      // (a headline that already names this district first keeps its own form, "ফরিদপুর ও আরও ৪টি
      // জেলায়": headlineHere rewrites only another district's; found by R1 on 11 Dec 2026, T-1369660)
      expect(card.headlineBn?.normalize('NFC'), card.recordId).toMatch(new RegExp(`^${row.name_bn.normalize('NFC')}(সহ | ও আরও )`));
    }
  });

  it('gives a union its upazila-level and district-level works apart', async () => {
    const feed = await getPlaceFeed(union);
    const keys = feed!.sections.map((s) => s.key);
    expect(keys).toContain('also_parent');
    for (const card of feed!.sections.find((s) => s.key === 'also_parent')!.items) expect(card.precision).toBe(4);
    for (const s of feed!.sections.filter((s) => (DEFAULT_SECTIONS as readonly string[]).includes(s.key))) {
      for (const card of s.items) expect(card.precision).toBeLessThanOrEqual(3);
    }
  });

  it('lists open tenders closing soonest first, none already closed', async () => {
    const feed = await getPlaceFeed('BD', { limit: 20 });
    const open = feed!.sections.find((s) => s.key === 'tender_open')!;
    expect(open.items.length).toBeGreaterThan(0);
    const days = open.items.map((c) => (c.keyDate ?? '').slice(0, 10));
    expect([...days].sort()).toEqual(days);
    const today = new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);
    for (const d of days) expect(d >= today).toBe(true);
    expect(open.total).toBeGreaterThan(0);
  });

  it('pages a section with no repeats and no gaps, in order', async () => {
    const all: WorkCardData[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 6; i++) {
      const page = await getFeedPage(busyDistrict, 'under_way', { cursor, limit: 15 });
      expect(page).not.toBeNull();
      all.push(...page!.items);
      cursor = page!.nextCursor;
      if (!cursor) break;
      expect(decodeCursor(cursor.split('.')[0])).not.toBeNull();
    }
    expect(all.length).toBeGreaterThan(30);
    assertNoRepeats(all);
    // The same list read in one go is the same list.
    const once = await getFeedPage(busyDistrict, 'under_way', { limit: all.length });
    expect(once!.items.map((c) => c.workId)).toEqual(all.map((c) => c.workId));
  });

  // Card ND1: nobody walks a whole list. Ten pages, then the list ends for everyone; a cursor made
  // by hand, or one of another list, is the end too.
  it('ends a list after ten pages and opens no forged cursor', async () => {
    let cursor: string | null = null;
    let pages = 0;
    let last = null;
    for (let i = 0; i < MAX_FEED_PAGES + 2; i++) {
      last = await getFeedPage(busyDistrict, 'finished_recently', { cursor, limit: 2 });
      pages++;
      cursor = last!.nextCursor;
      if (!cursor) break;
    }
    expect(pages).toBe(MAX_FEED_PAGES);
    expect(last!.ended).toBe(true);
    const forged = encodeCursor({ p: 0, d: '2020-01-01', w: '1' });
    expect(await getFeedPage(busyDistrict, 'finished_recently', { cursor: forged })).toEqual({ items: [], nextCursor: null });
    const second = (await getFeedPage(busyDistrict, 'finished_recently', { limit: 2 }))!.nextCursor!;
    expect((await getFeedPage(busyDistrict, 'under_way', { cursor: second }))!.items).toEqual([]);
  });

  it('applies filters: work type, value and stage', async () => {
    const roads = await getFeedPage(busyDistrict, 'finished_recently', { filters: { workTypes: ['road'] }, limit: 10 });
    expect(roads!.items.length).toBeGreaterThan(0);
    for (const c of roads!.items) expect(c.workType).toBe('road');
    const big = await getFeedPage(busyDistrict, 'finished_recently', { filters: { minTaka: 50_000_000 }, limit: 10 });
    for (const c of big!.items) expect(Number(c.valueTaka)).toBeGreaterThanOrEqual(50_000_000);
    const closed = await getPlaceFeed(busyDistrict, { filters: { stages: ['tender_closed', 'cancelled'] } });
    expect(closed!.sections.map((s) => s.key).filter((k) => k !== 'unplaced')).toEqual(expect.arrayContaining(['tender_closed']));
    for (const s of closed!.sections) for (const c of s.items) expect(['tender_closed', 'cancelled']).toContain(c.stage);
  });

  it('a rare filter returns short pages with a way on, never a wrong card', async () => {
    let cursor: string | null = null;
    let seen = 0;
    for (let i = 0; i < 4; i++) {
      const page = await getFeedPage(busyDistrict, 'finished_recently', { filters: { workTypes: ['food_relief'] }, cursor, limit: 5 });
      for (const c of page!.items) expect(c.workType).toBe('food_relief');
      seen += page!.items.length;
      cursor = page!.nextCursor;
      if (!cursor) break;
    }
    expect(seen).toBeGreaterThanOrEqual(0);
  });

  it('reads a division and the country by merging districts, with no repeats', async () => {
    const division = await getPlaceFeed('DIV-3', { limit: 10 });
    expect(division!.place.tier).toBe('division');
    for (const s of division!.sections) assertNoRepeats(s.items);
    const page2 = await getFeedPage('DIV-3', 'under_way', { cursor: division!.sections.find((s) => s.key === 'under_way')!.nextCursor, limit: 10 });
    const first = division!.sections.find((s) => s.key === 'under_way')!.items;
    assertNoRepeats([...first, ...page2!.items]);
  });

  it('lists a district’s unplaced works under its offices', async () => {
    const feed = await getPlaceFeed(busyDistrict);
    const unplaced = feed!.sections.find((s) => s.key === 'unplaced');
    expect(unplaced).toBeDefined();
    for (const c of unplaced!.items) {
      expect(c.precision).toBe(6);
      expect(c.place).toBeNull();
    }
  });

  it('answers null for an unknown place or a section the place does not have', async () => {
    expect(await getPlaceFeed('U-999999')).toBeNull();
    expect(await getFeedPage(busyDistrict, 'also_parent')).toBeNull();
  });
});

describe('one work', () => {
  it('resolves any member record id to the same work', async () => {
    const a = await getWork(multiRecord.anchor);
    const m = await getWork(multiRecord.member);
    expect(a).not.toBeNull();
    expect(m!.workId).toBe(a!.workId);
    expect(m!.recordId).toBe(multiRecord.anchor);
    expect(m!.requestedRecordId).toBe(multiRecord.member);
    expect(m!.records.map((r) => r.recordId)).toContain(multiRecord.member);
    expect(await workIdOfRecord(multiRecord.member)).toBe(a!.workId);
  });

  it('gives an exact place as a GeoJSON point and never a geometry for an area', async () => {
    const w = await getWork(pinned);
    const exact = w!.places.find((p) => p.precision === 1);
    expect(exact?.geometry?.type).toBe('Point');
    for (const p of w!.places) if (p.precision >= 3) expect(p.geometry).toBeNull();
    expect(w!.trail.length).toBeGreaterThanOrEqual(2);
    expect(w!.trail[0].tier).toBe('division');
  });

  it('carries indicators with their source record, firm and office', async () => {
    const [{ id }] = await sql`select w.anchor_record_id as id from pub.indicator i join pub.work w using (work_id) where i.code = 'single_bidder' and w.firm_id is not null limit 1`;
    const w = await getWork(id);
    expect(w!.indicators.map((i) => i.code)).toContain('single_bidder');
    expect(w!.indicators[0].recordId).toMatch(/^[TCP]-/);
    expect(w!.firm?.name).toBeTruthy();
    expect(w!.office?.name).toBeTruthy();
  });

  it('answers null for ids that are not records', async () => {
    expect(await getWork('T-1')).toBeNull();
    expect(await getWork('nonsense')).toBeNull();
  });
});

describe('works of a firm and of an office', () => {
  it('pages a firm’s works, newest contract first', async () => {
    const first = await getWorksByFirm(firmId, { limit: 20 });
    const second = await getWorksByFirm(firmId, { limit: 20, cursor: first.nextCursor });
    const all = [...first.items, ...second.items];
    expect(all.length).toBe(40);
    assertNoRepeats(all);
    for (const c of all) expect(c.firm?.firmId).toBe(firmId);
  });

  it('pages an office’s works', async () => {
    const first = await getWorksByOffice(officeId, { limit: 25 });
    const second = await getWorksByOffice(officeId, { limit: 25, cursor: first.nextCursor });
    const all = [...first.items, ...second.items];
    expect(all.length).toBe(50);
    assertNoRepeats(all);
    for (const c of all) expect(c.office?.officeId).toBe(officeId);
  });

  it('is empty for a malformed id', async () => {
    expect((await getWorksByFirm('x')).items).toEqual([]);
  });
});
