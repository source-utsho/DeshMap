// What /following is told about a followed office (network step 1, A19): its new tenders and its
// newly signed contracts of the last 180 days, newest first. Reads the live pub only; writes nothing.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from '../db';
import { NEWS_CARDS } from './api';
import { followUpdates } from './updates';
import { CONTRACT_WINDOW_DAYS, dhakaToday, MAX_TRACKED } from './watch';

const now = new Date();
const today = dhakaToday(now);
const from = dhakaToday(new Date(now.getTime() - CONTRACT_WINDOW_DAYS * 86_400_000));
let officeId = '';

beforeAll(async () => {
  // The office with the most tenders and signings in the window today: whatever the data, the
  // largest case is tested (a fixed id would go stale after a rebuild).
  const [row] = await sql<{ office_id: string }[]>`
    select office_id::text as office_id from pub.work
     where office_id is not null
       and ((published_at at time zone 'Asia/Dhaka')::date between ${from}::date and ${today}::date or signed_at between ${from}::date and ${today}::date)
     group by office_id order by count(*) desc limit 1`;
  officeId = row.office_id;
});

afterAll(async () => {
  await sql.end({ timeout: 5 });
});

type Office = Extract<Awaited<ReturnType<typeof followUpdates>>['items'][number], { kind: 'office'; found: true }>;

async function ask(seen: string[] | null, since = '2020-01-01T00:00:00Z'): Promise<Office> {
  const answer = await followUpdates([{ kind: 'office', id: officeId, since, seen }], now);
  const item = answer.items[0];
  expect(item).toMatchObject({ kind: 'office', id: officeId, found: true });
  return item as Office;
}

describe('a followed office', () => {
  it('lists its tenders and contracts of the last 180 days, newest first', async () => {
    const office = await ask(null);
    const [named] = await sql<{ name: string }[]>`select name from pub.office where office_id = ${officeId}::bigint`;
    expect(office.office).toMatchObject({ officeId, name: named.name });
    expect(office.office.nWorks).toBeGreaterThan(0);

    expect(office.ids.length).toBeGreaterThan(0);
    expect(office.ids.length).toBeLessThanOrEqual(MAX_TRACKED);
    expect(new Set(office.ids).size).toBe(office.ids.length);
    const tenders = office.ids.filter((id) => id.startsWith('tender:'));
    const contracts = office.ids.filter((id) => id.startsWith('signed:'));
    expect(tenders.length + contracts.length).toBe(office.ids.length);
    expect(tenders.length).toBeGreaterThan(0);
    expect(contracts.length).toBeGreaterThan(0);

    // Each id against pub itself: the office's, in the window, never after today, not a cancelled
    // tender, and the list in date order.
    const workIds = office.ids.map((id) => id.split(':')[1]);
    const rows = await sql<{ work_id: string; office_id: string; tender_day: string | null; signed_day: string | null; stage: string }[]>`
      select work_id::text as work_id, office_id::text as office_id, stage,
             ((published_at at time zone 'Asia/Dhaka')::date)::text as tender_day, signed_at::text as signed_day
        from pub.work where work_id = any(${workIds}::bigint[])`;
    const byWork = new Map(rows.map((r) => [r.work_id, r]));
    const days = office.ids.map((id) => {
      const [event, workId] = id.split(':');
      const row = byWork.get(workId)!;
      expect(row.office_id).toBe(officeId);
      const day = event === 'tender' ? row.tender_day : row.signed_day;
      if (event === 'tender') expect(row.stage).not.toBe('cancelled');
      expect(day).not.toBeNull();
      expect(day! >= from && day! <= today).toBe(true);
      return day!;
    });
    expect([...days].sort().reverse()).toEqual(days);

    // Followed long ago and never looked: everything in the window is news; up to NEWS_CARDS cards.
    expect(office.newIds).toEqual(office.ids);
    expect(office.newTenders).toBe(tenders.length);
    expect(office.newContracts).toBe(contracts.length);
    expect(office.news.length).toBeGreaterThan(0);
    expect(office.news.length).toBeLessThanOrEqual(NEWS_CARDS);
    expect(office.news[0].itemId).toBe(office.ids[0]);
    expect(office.news[0].card.workId).toBe(office.ids[0].split(':')[1]);
  });

  it('tells new from seen, and a fresh follow does not flood', async () => {
    const all = await ask(null);
    const later = await ask(all.ids.slice(1));
    expect(later.newIds).toEqual([all.ids[0]]);
    expect(later.newTenders + later.newContracts).toBe(1);
    expect(later.news.map((n) => n.itemId)).toEqual([all.ids[0]]);

    const justFollowed = await ask(null, now.toISOString());
    expect(justFollowed.newIds).toEqual([]);
    expect(justFollowed.news).toEqual([]);
  });

  it('an office not in the record is not found', async () => {
    const answer = await followUpdates([{ kind: 'office', id: '1', since: '2026-01-01T00:00:00Z' }], now);
    expect(answer.items).toEqual([{ kind: 'office', id: '1', found: false }]);
  });
});
