// Integration tests of the Now feed against the live `pub` (read only). Places and works are picked
// from the data so the tests survive a rebuild; only invariants are asserted, never today's counts.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from '../db';
import { eventsOf, NOW_EVENTS, NOW_PAGE, nowWindow, type NowEvent } from '../now/rules';
import { feedClock } from './sections';
import { getNowFold, getNowFollowing, getNowFollowingFold, getNowPage, type NowEventItem, type NowFoldItem, type NowItem, type NowList, type NowPage, type NowRecordItem } from './now';

const today = feedClock().today;

let busyUpazila: string;
let busyDistrict: string;
let quietUnion: { id: string; parent: string };
let busyOffice: string;
let busyFirm: string;

beforeAll(async () => {
  [{ id: busyUpazila }] = await sql`select upazila_id as id from pub.work_place where upazila_id like 'U-%' group by 1 order by count(*) desc limit 1`;
  [{ id: busyDistrict }] = await sql`select district_id as id from pub.work_place where district_id is not null group by 1 order by count(*) desc limit 1`;
  // A union with no work at all: certainly no event in 30 days.
  [quietUnion] = await sql`
    select p.place_id as id, p.parent_id as parent from pub.place p
     where p.tier = 'union' and p.status = 'current'
       and not exists (select 1 from pub.work_place wp where wp.union_id = p.place_id)
     order by p.place_id limit 1`;
  [{ id: busyOffice }] = await sql`select office_id::text as id from pub.work where signed_at > ${today}::date - 30 group by 1 order by count(*) desc limit 1`;
  [{ id: busyFirm }] = await sql`select firm_id::text as id from pub.work where firm_id is not null and signed_at > ${today}::date - 180 group by 1 order by count(*) desc limit 1`;
});

afterAll(async () => {
  await sql.end({ timeout: 5 });
});

const ORDER = (e: NowEvent) => NOW_EVENTS.indexOf(e);

/** All there is: no test here asks for posts (now-with-posts.int.test.ts does). */
const recorded = (items: NowItem[]) => items as NowRecordItem[];

function assertFeedOrder(items: NowItem[]) {
  for (let i = 1; i < items.length; i++) {
    const a = recorded(items)[i - 1]!;
    const b = recorded(items)[i]!;
    expect(a.date >= b.date, `newest first at ${i}`).toBe(true);
    if (a.date === b.date) expect(ORDER(a.event) <= ORDER(b.event), `kind order at ${i}`).toBe(true);
  }
}

function events(page: NowList): NowEventItem[] {
  return page.items.filter((i): i is NowEventItem => i.type === 'event');
}

/** The pub.work columns the rules read, for the works of these items. */
async function datesOf(workIds: string[]) {
  const rows = await sql<{ work_id: string; stage: string; published_at: string | null; signed_at: string | null; planned_completion: string | null; status_end: string | null; overdue: boolean | null }[]>`
    select work_id::text, stage, to_char(published_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as published_at, signed_at::text, planned_completion::text, status_end::text, overdue
      from pub.work where work_id = any(${workIds}::bigint[])`;
  return new Map(rows.map((r) => [r.work_id, r]));
}

async function assertEventsFromRecord(items: NowEventItem[]) {
  const dates = await datesOf(items.map((i) => i.card.workId));
  for (const item of items) {
    const w = dates.get(item.card.workId)!;
    expect(w, item.key).toBeDefined();
    const expected = eventsOf(
      { stage: w.stage, publishedAt: w.published_at, signedAt: w.signed_at, plannedCompletion: w.planned_completion, statusEnd: w.status_end, overdue: w.overdue },
      today,
    );
    expect(expected, `${item.key} is one of the work's own events`).toContainEqual({ event: item.event, date: item.date });
  }
}

describe('a place page', () => {
  it('the busiest upazila: at most 50 items, newest first, within 30 days, each event from the record', async () => {
    const page = (await getNowPage(busyUpazila, { reach: 'upazila' }))!;
    expect(page).not.toBeNull();
    expect(page.place.placeId).toBe(busyUpazila);
    expect(page.reach).toBe('upazila');
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.length).toBeLessThanOrEqual(NOW_PAGE);
    assertFeedOrder(page.items);
    const { from, to } = nowWindow(today, false);
    for (const item of page.items) {
      expect(item.date >= from && item.date <= to, `${item.key} in the window`).toBe(true);
      expect(item.date <= today, 'no date after today').toBe(true);
    }
    await assertEventsFromRecord(events(page));
    expect(new Set(page.items.map((i) => i.key)).size).toBe(page.items.length);
  });

  it('no tender on a cancelled work, and "due" only when the work counts as overdue', async () => {
    const page = (await getNowPage(busyDistrict, { reach: 'district' }))!;
    const older = (await getNowPage(busyDistrict, { reach: 'district', older: true }))!;
    const all = [...events(page), ...events(older)];
    const dates = await datesOf(all.map((i) => i.card.workId));
    for (const item of all) {
      const w = dates.get(item.card.workId)!;
      if (item.event === 'tender') expect(w.stage, item.key).not.toBe('cancelled');
      if (item.event === 'due') {
        expect(w.overdue, item.key).toBe(true);
        expect(item.date < today).toBe(true);
      }
    }
    const { from, to } = nowWindow(today, true);
    for (const item of older.items) expect(item.date >= from && item.date <= to, `${item.key} in the older window`).toBe(true);
  });

  it('due: every overdue work of the place whose end date fell in the 30 days is announced, no other', async () => {
    const { from } = nowWindow(today, false);
    const [{ n }] = await sql<{ n: number }[]>`
      select count(*)::int as n from pub.work w
       where w.work_id in (select work_id from pub.work_place where upazila_id = ${busyUpazila})
         and w.overdue and greatest(w.planned_completion, w.status_end) between ${from}::date and ${today}::date - 1`;
    let seen = 0;
    let cursor: string | null = null;
    let complete = false;
    for (let i = 0; i < 10; i++) {
      const page: NowPage = (await getNowPage(busyUpazila, { reach: 'upazila', cursor }))!;
      for (const item of recorded(page.items)) if (item.event === 'due') seen += item.type === 'fold' ? item.n : 1;
      cursor = page.nextCursor;
      if (!cursor) {
        complete = !page.ended;
        break;
      }
    }
    // What is shown never exceeds the record; when the whole list was read, it is the record.
    expect(seen).toBeLessThanOrEqual(n);
    if (complete) expect(seen).toBe(n);
  });

  it('the cursor continues without repeats, older and older', async () => {
    const first = (await getNowPage(busyDistrict, { reach: 'district' }))!;
    expect(first.nextCursor, 'the busiest district has more than one page in 30 days').not.toBeNull();
    const second = (await getNowPage(busyDistrict, { reach: 'district', cursor: first.nextCursor }))!;
    expect(second.items.length).toBeGreaterThan(0);
    const keys = new Set(first.items.map((i) => i.key));
    for (const item of second.items) expect(keys.has(item.key), `${item.key} repeated`).toBe(false);
    assertFeedOrder([...first.items, ...second.items]);
    // A cursor of one list does not continue another, and a forged one ends the list.
    const elsewhere = (await getNowPage(busyUpazila, { reach: 'upazila', cursor: first.nextCursor }))!;
    expect(elsewhere.items).toEqual([]);
    expect(elsewhere.nextCursor).toBeNull();
    const forged = (await getNowPage(busyDistrict, { reach: 'district', cursor: `${first.nextCursor!.slice(0, -3)}AAA` }))!;
    expect(forged.items).toEqual([]);
  });

  it('a union with no events is thin, offers the upazila, and falls back to a wider reach with events', async () => {
    const page = (await getNowPage(quietUnion.id, { reach: 'union' }))!;
    expect(page.place.placeId).toBe(quietUnion.id);
    expect(page.items).toEqual([]);
    expect(page.thin).toBe(true);
    expect(page.wider).toBe('upazila');
    expect(page.fallback, 'never an empty screen while the country has events').toBeDefined();
    expect(page.fallback!.items.length).toBeGreaterThan(0);
    expect(['upazila', 'district', 'country']).toContain(page.fallback!.reach);
  });

  it('reach is read from the place on the map', async () => {
    const up = (await getNowPage(quietUnion.id, { reach: 'upazila' }))!;
    expect(up.place.placeId).toBe(quietUnion.parent);
    expect(up.reach).toBe('upazila');
    const district = (await getNowPage(busyUpazila, { reach: 'district' }))!;
    expect(district.place.tier).toBe('district');
    const country = (await getNowPage(busyUpazila, { reach: 'country' }))!;
    expect(country.place.placeId).toBe('BD');
    expect(country.items.length).toBeGreaterThan(0);
    // A union reach from an upazila is the upazila itself: nothing narrower is invented.
    const narrow = (await getNowPage(busyUpazila, { reach: 'union' }))!;
    expect(narrow.place.placeId).toBe(busyUpazila);
    expect(await getNowPage('U-0', { reach: 'upazila' })).toBeNull();
  });
});

describe('item fields are card fields', () => {
  const ITEM_KEYS = ['type', 'key', 'event', 'date', 'card', 'officeId', 'firmId', 'placeIds'];
  const FOLD_KEYS = ['type', 'key', 'event', 'date', 'officeId', 'officeName', 'n', 'open'];
  const CARD_KEYS = ['workId', 'recordId', 'headlineBn', 'headlineEn', 'title', 'workType', 'stage', 'valueTaka', 'valueKind', 'keyDate', 'planStale', 'place', 'precision', 'firm', 'office'];

  it('an item carries the work card and ids the card already shows, nothing else', async () => {
    const pages = [(await getNowPage(busyUpazila, { reach: 'upazila' }))!, (await getNowPage(busyDistrict, { reach: 'district' }))!];
    let folds = 0;
    for (const item of pages.flatMap((p) => recorded(p.items))) {
      if (item.type === 'fold') {
        folds++;
        for (const k of Object.keys(item)) expect(FOLD_KEYS, `fold key ${k}`).toContain(k);
        continue;
      }
      for (const k of Object.keys(item)) expect(ITEM_KEYS, `item key ${k}`).toContain(k);
      for (const k of Object.keys(item.card)) expect(CARD_KEYS, `card key ${k}`).toContain(k);
      expect(item.officeId).toBe(item.card.office?.officeId ?? null);
      expect(item.firmId).toBe(item.card.firm?.firmId ?? null);
      for (const id of item.placeIds) expect(typeof id).toBe('string');
    }
    void folds;
    // No contact of an official anywhere in the answer.
    const text = JSON.stringify(pages);
    expect(text).not.toMatch(/@[a-z0-9-]+\.[a-z]/i);
    // Titles may say "mobile court"; what must never appear is a contact field or a mobile number.
    expect(text).not.toMatch(/"[a-z_]*(phone|mobile|email|contact)[a-z_]*":/i);
    expect(text).not.toMatch(/(?<!\d)(\+?88)?01[3-9]\d{8}(?!\d)/);
  });
});

describe('folds', () => {
  it('more than 3 of one kind from one office on one day fold, and the fold opens to at most 50 of exactly those', async () => {
    let fold: NowFoldItem | undefined;
    for (const [place, reach] of [[busyDistrict, 'district'], ['BD', 'country']] as const) {
      for (const older of [false, true]) {
        const page = (await getNowPage(place, { reach, older }))!;
        fold = page.items.find((i): i is NowFoldItem => i.type === 'fold');
        if (fold) break;
      }
      if (fold) break;
    }
    expect(fold, 'a fold somewhere in the busiest district or the country').toBeDefined();
    expect(fold!.n).toBeGreaterThan(3);
    const opened = (await getNowFold(fold!.open))!;
    expect(opened).not.toBeNull();
    expect(opened.n).toBe(fold!.n);
    expect(opened.items.length).toBe(Math.min(fold!.n, NOW_PAGE));
    for (const item of opened.items) {
      expect(item.event).toBe(fold!.event);
      expect(item.date).toBe(fold!.date);
      expect(item.officeId).toBe(fold!.officeId);
    }
    expect(new Set(opened.items.map((i) => i.card.workId)).size).toBe(opened.items.length);
    await assertEventsFromRecord(opened.items);
    expect(await getNowFold(`${fold!.open.slice(0, -2)}xx`)).toBeNull();
    expect(await getNowFold('nonsense')).toBeNull();
  });
});

describe('following', () => {
  it('shows only events of what is followed, from anywhere', async () => {
    const page = await getNowFollowing([
      { kind: 'firm', id: busyFirm },
      { kind: 'place', id: busyUpazila },
    ], { older: true });
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.length).toBeLessThanOrEqual(NOW_PAGE);
    assertFeedOrder(page.items);
    const ev = events(page);
    const ids = ev.map((i) => i.card.workId);
    const [inUpazila] = await sql<{ ids: string[] }[]>`
      select coalesce(array_agg(distinct work_id::text), '{}') as ids from pub.work_place where upazila_id = ${busyUpazila} and work_id = any(${ids}::bigint[])`;
    const placed = new Set(inUpazila!.ids);
    for (const item of ev) expect(item.firmId === busyFirm || placed.has(item.card.workId), item.key).toBe(true);
    await assertEventsFromRecord(ev);
  });

  it('an office follow (once the kind exists) and a work follow are read too; nothing followed, nothing shown', async () => {
    const office = await getNowFollowing([{ kind: 'office', id: busyOffice }], {});
    expect(office.items.length).toBeGreaterThan(0);
    for (const item of office.items) expect(item.officeId).toBe(busyOffice);
    const one = events(office)[0];
    if (one) {
      const work = await getNowFollowing([{ kind: 'work', id: one.card.recordId }], {});
      expect(work.items.every((i) => i.type === 'event' && i.card.workId === one.card.workId)).toBe(true);
      expect(work.items.length).toBeGreaterThan(0);
    }
    expect((await getNowFollowing([], {})).items).toEqual([]);
    expect((await getNowFollowing([{ kind: 'place', id: 'U-0' }], {})).items).toEqual([]);
  });

  it('a fold of the followed list opens with the same list', async () => {
    const list = [{ kind: 'office', id: busyOffice }];
    let fold: NowFoldItem | undefined;
    for (const older of [false, true]) {
      fold = (await getNowFollowing(list, { older })).items.find((i): i is NowFoldItem => i.type === 'fold');
      if (fold) break;
    }
    if (!fold) return; // the busiest office folded nothing in 180 days: nothing to open
    const opened = (await getNowFollowingFold(list, fold.open))!;
    expect(opened.n).toBe(fold.n);
    expect(opened.items.length).toBe(Math.min(fold.n, NOW_PAGE));
    expect(await getNowFold(fold.open), 'a following fold is not a place fold').toBeNull();
  });

  it('following writes nothing: no row for this test’s ids appears in any app table', async () => {
    const recordId = (await sql<{ id: string }[]>`select anchor_record_id as id from pub.work where signed_at > ${today}::date - 30 limit 1`)[0]!.id;
    const targets = [busyFirm, busyUpazila, busyOffice, recordId];
    const count = async () => {
      const [row] = await sql<Record<string, number>[]>`
        select (select count(*)::int from app.follow where target_id = any(${targets})) as follow,
               (select count(*)::int from app.watch_target where target_id = any(${targets})) as watch_target,
               (select count(*)::int from app.watch_seen where target_id = any(${targets})) as watch_seen,
               (select count(*)::int from app.follow_event where target_id = any(${targets})) as follow_event,
               (select count(*)::int from app.push_log where target_id = any(${targets})) as push_log`;
      return row;
    };
    const before = await count();
    await getNowFollowing(
      [
        { kind: 'firm', id: busyFirm },
        { kind: 'place', id: busyUpazila },
        { kind: 'office', id: busyOffice },
        { kind: 'work', id: recordId },
      ],
      {},
    );
    expect(await count()).toEqual(before);
  });
});
