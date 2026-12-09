import { afterAll, describe, expect, it } from 'vitest';
import { sql } from '../db';
import { getFirm, getFirmStats } from './firms';
import { getOffice, getOfficeStats } from './offices';
import {
  getPlace,
  getPlaceAncestors,
  getPlaceChildren,
  getPlaceOutline,
  getPlaceStats,
  getPlaceSummary,
  getTopFirms,
  getTopOffices,
  resolvePlace,
} from './places';
import { search, toTsQuery } from './search';

afterAll(async () => {
  await sql.end({ timeout: 5 });
});

describe('places', () => {
  it('finds a place by id and by slug', async () => {
    const byId = await getPlace('U-166');
    expect(byId?.nameEn).toBe('Kapasia');
    expect(byId?.tier).toBe('upazila');
    expect(byId?.bbox).toHaveLength(4);
    const bySlug = await resolvePlace(byId!.slug);
    expect(bySlug?.placeId).toBe('U-166');
    expect(await resolvePlace('U-166')).toMatchObject({ placeId: 'U-166' });
    expect(await resolvePlace('no-such-place-anywhere')).toBeNull();
    expect(await resolvePlace('Robert; drop table')).toBeNull();
  });

  it('walks up the tree from a union to its division', async () => {
    const [{ id }] = await sql`select place_id as id from pub.place where tier = 'union' and parent_id = 'U-166' and status = 'current' limit 1`;
    const trail = await getPlaceAncestors(id, { includeSelf: true });
    expect(trail.map((p) => p.tier)).toEqual(['division', 'district', 'upazila', 'union']);
    expect(trail[2].placeId).toBe('U-166');
    expect((await getPlaceAncestors('D-20', { includeNational: true }))[0].placeId).toBe('BD');
  });

  it('lists children ranked, current ones only', async () => {
    const children = await getPlaceChildren('D-20');
    expect(children.length).toBeGreaterThan(3);
    expect(children.map((c) => c.placeId)).toContain('U-166');
    const ranks = children.map((c) => c.rankInParent).filter((r): r is number => r !== null);
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
  });

  it('summarises a place, and its statistics add up to the summary', async () => {
    const summary = await getPlaceSummary('U-166');
    expect(summary!.nWorks).toBeGreaterThan(0);
    const byYear = await getPlaceStats('U-166', 'year');
    expect(byYear.reduce((s, r) => s + r.n, 0)).toBe(summary!.nWorks);
    const byStage = await getPlaceStats('U-166', 'stage');
    expect(byStage.map((r) => r.key)).toContain('under_way');
    const byType = await getPlaceStats('U-166', 'type', { fiscalYear: summary!.fiscalYear! });
    expect(byType.reduce((s, r) => s + r.n, 0)).toBe(summary!.nWorksFy);
  });

  it('names the firms and offices most active in a place', async () => {
    const firms = await getTopFirms('U-166', 5);
    expect(firms.length).toBeGreaterThan(0);
    const takas = firms.map((f) => Number(f.taka ?? 0));
    expect([...takas].sort((a, b) => b - a)).toEqual(takas);
    expect((await getTopOffices('U-166', 5)).length).toBeGreaterThan(0);
    expect(await getTopFirms('DIV-3')).toEqual([]);
  });

  it('draws an outline only where there is one', async () => {
    const outline = JSON.parse((await getPlaceOutline('U-166', 'z9'))!);
    expect(outline.type).toBe('MultiPolygon');
  });
});

describe('firms and offices', () => {
  it('reads a firm with its debarment list and statistics', async () => {
    const [{ id }] = await sql`select firm_id::text as id from pub.firm where jsonb_array_length(debarment) > 0 order by n_contracts desc limit 1`;
    const firm = await getFirm(id);
    expect(firm!.name).toBeTruthy();
    expect(firm!.debarments.length).toBeGreaterThan(0);
    expect(firm!.debarments[0].sourceUrl).toMatch(/^https:/);
    const stats = await getFirmStats(id);
    expect(stats!.byYear.length).toBeGreaterThan(0);
    expect(await getFirm('0')).toBeNull();
  });

  it('reads an office with its statistics', async () => {
    const [{ id }] = await sql`select office_id::text as id from pub.office order by n_works desc limit 1`;
    const office = await getOffice(id);
    expect(office!.nWorks).toBeGreaterThan(0);
    const stats = await getOfficeStats(id);
    expect(stats!.byYear.reduce((s, y) => s + y.nWorks, 0)).toBe(office!.nWorks);
  });
});

describe('search', () => {
  it('builds a safe prefix query from words', () => {
    expect(toTsQuery('Kapasia road')).toBe('kapasia & road');
    expect(toTsQuery('Kapasia road', true)).toBe('kapasia & road:*');
    expect(toTsQuery("a ' & | ! :*")).toBeNull();
    expect(toTsQuery("o'brien & co")).toBe('brien & co');
    expect(toTsQuery('PAB/UZR-41 (road)')).toBe('pab/uzr-41 & road');
    expect(toTsQuery('কাপাসিয়া সড়ক', true)).toBe('কাপাসিয়া & সড়ক:*');
  });

  it('finds places by any spelling, in Bangla and English', async () => {
    expect((await search('kapasia')).places.map((p) => p.placeId)).toContain('U-166');
    expect((await search('কাপাসিয়া')).places.map((p) => p.placeId)).toContain('U-166');
    expect((await search('Comilla')).places.map((p) => p.nameEn)).toContain('Cumilla');
  });

  it('goes straight to the work for a tender number or a record id', async () => {
    const [{ tender, anchor }] = await sql`select r.tender_id::text as tender, w.anchor_record_id as anchor from pub.record r join pub.work w using (work_id) where r.kind = 'tender' limit 1`;
    expect((await search(tender)).exact?.recordId).toBe(anchor);
    expect((await search(`T-${tender}`)).exact?.recordId).toBe(anchor);
  });

  it('finds works, firms and offices by words', async () => {
    const r = await search('kapasia road');
    expect(r.works.length).toBeGreaterThan(0);
    expect((await search('traders')).firms.length).toBeGreaterThan(0);
    expect((await search('LGED')).offices.length).toBeGreaterThan(0);
    expect((await search('x')).places).toEqual([]);
  });
});

// Review round 1 (9 Dec 2026): the country page said "Under way 47,930" over its feed and 42,326 in
// its stage block; the API's underWay counted the overdue works too.
describe('works under way, counted once', () => {
  it('leave the overdue works out, in the summary and in the feed’s heading alike', async () => {
    const { getPlaceFeed } = await import('./works');
    const { getPlaceStats } = await import('./places');
    for (const id of ['BD', 'DIV-5']) {
      const [raw] = await sql<{ n_under_way: number; n_overdue: number }[]>`select n_under_way, n_overdue from pub.place_summary where place_id = ${id}`;
      const summary = await getPlaceSummary(id);
      expect(summary!.nUnderWay + summary!.nOverdue, id).toBe(raw.n_under_way);
      const feed = await getPlaceFeed(id, { limit: 1 });
      const section = feed!.sections.find((s) => s.key === 'under_way');
      expect(section?.total, id).toBe(summary!.nUnderWay);
      const stages = await getPlaceStats(id, 'stage');
      const underWay = stages.filter((r) => r.key === 'under_way').reduce((s, r) => s + r.n - r.nOverdue - r.nCompletionUnpublished, 0);
      expect(underWay, id).toBe(summary!.nUnderWay);
    }
  });
});
