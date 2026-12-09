import { afterAll, describe, expect, it } from 'vitest';
import { sql } from '../db';
import { getFirm } from './firms';
import { getOffice } from './offices';
import { getPlaceSummary } from './places';
import { getFirmProfile, getOfficeProfile, getPlaceParties, getPlacePrecision, getRankedChildren, getShapes } from './profiles';

afterAll(async () => {
  await sql.end({ timeout: 5 });
});

async function timed<T>(fn: () => Promise<T>): Promise<[T, number]> {
  const start = performance.now();
  const value = await fn();
  return [value, performance.now() - start];
}

describe('place precision', () => {
  it('adds up to the place’s works, and the coarsest level is the summary’s "placed here only"', async () => {
    for (const id of ['U-166', 'D-20']) {
      const [rows, summary] = await Promise.all([getPlacePrecision(id), getPlaceSummary(id)]);
      expect(rows.reduce((s, r) => s + r.n, 0), id).toBe(summary!.nWorks);
      expect(rows.at(-1)!.n, id).toBe(summary!.nPlacedHereOnly);
      expect(Math.max(...rows.map((r) => r.precision)), id).toBe(id.startsWith('U') ? 4 : 5);
    }
  });

  it('the country counts every work, the unplaced among them', async () => {
    const rows = await getPlacePrecision('BD');
    const summary = await getPlaceSummary('BD');
    // The hourly tender update adds works between nightly builds; the summary waits for the night.
    const total = rows.reduce((s, r) => s + r.n, 0);
    expect(Math.abs(total - summary!.nWorks)).toBeLessThan(summary!.nWorks * 0.001);
    expect(rows.find((r) => r.precision === 6)!.n).toBeGreaterThan(0);
  });

  it('is kept: a second call costs nothing', async () => {
    await getPlacePrecision('D-10');
    const [, ms] = await timed(() => getPlacePrecision('D-10'));
    expect(ms).toBeLessThan(5);
  });
});

describe('children and parties', () => {
  it('ranks the children of each tier from 1', async () => {
    const children = await getRankedChildren('D-20');
    const upazilas = children.filter((c) => c.tier === 'upazila');
    expect(upazilas.length).toBeGreaterThan(3);
    expect(upazilas[0].rankInParent).toBe(1);
    expect(upazilas.every((c) => c.population !== null && c.takaPerPersonPrevFy !== null)).toBe(true);
    const unions = await getRankedChildren('U-166');
    expect(unions.every((c) => c.takaPerPersonPrevFy === null)).toBe(true);
    expect(unions[0].rankInParent).toBe(1);
  });

  it('gives firms and offices for the country, a division and a district', async () => {
    for (const id of ['BD', 'DIV-3', 'D-20', 'U-166']) {
      const [parties, ms] = await timed(() => getPlaceParties(id, 5));
      expect(parties.firms.length, id).toBe(5);
      expect(parties.offices.length, id).toBe(5);
      expect(Number(parties.firms[0].taka), id).toBeGreaterThanOrEqual(Number(parties.firms[4].taka));
      console.log(`parties ${id}: ${ms.toFixed(0)} ms (first call)`);
    }
  });
});

describe('firm and office profiles', () => {
  it('a firm’s years add up to its contracts and its total', async () => {
    const [{ id }] = await sql<{ id: string }[]>`select firm_id::text as id from pub.firm order by n_contracts desc limit 1`;
    const [profile, ms] = await timed(() => getFirmProfile(id));
    const firm = await getFirm(id);
    console.log(`firm profile (busiest firm): ${ms.toFixed(0)} ms`);
    expect(profile!.byYear.reduce((s, y) => s + y.nWorks, 0)).toBe(firm!.nContracts);
    expect(profile!.stages.reduce((s, y) => s + y.n, 0)).toBe(firm!.nContracts);
    expect(profile!.districts.reduce((s, d) => s + d.n, 0) + profile!.unplaced.n).toBe(firm!.nContracts);
    const total = profile!.byYear.reduce((s, y) => s + Number(y.taka ?? 0), 0);
    expect(Math.abs(total - Number(firm!.totalTaka))).toBeLessThan(10);
    expect(profile!.offices.length).toBeGreaterThan(0);
    expect(profile!.nOffices).toBe(firm!.nOffices);
  });

  it('an office’s years and districts add up to its works; its dominant-firm notes are its own', async () => {
    const [{ id }] = await sql<{ id: string }[]>`
      select w.office_id::text as id from pub.indicator i join pub.work w using (work_id)
       where i.code = 'dominant_firm' group by 1 order by count(*) desc limit 1`;
    const [profile, ms] = await timed(() => getOfficeProfile(id));
    const office = await getOffice(id);
    console.log(`office profile (most dominant-firm notes): ${ms.toFixed(0)} ms`);
    expect(profile!.byYear.reduce((s, y) => s + y.nWorks, 0)).toBe(office!.nWorks);
    expect(profile!.stages.reduce((s, y) => s + y.n, 0)).toBe(office!.nWorks);
    expect(profile!.districts.reduce((s, d) => s + d.n, 0) + profile!.unplaced.n).toBe(office!.nWorks);
    expect(profile!.dominant.length).toBeGreaterThan(0);
    for (const note of profile!.dominant) {
      expect(note.office.id).toBe(id);
      expect(note.share).toBeGreaterThan(0.5);
      expect(note.recordId).toMatch(/^C-/);
    }
    const keys = profile!.dominant.map((d) => `${d.fiscalYear}|${d.firm.id}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('unknown ids give null', async () => {
    expect(await getFirmProfile('nonsense')).toBeNull();
    expect(await getOfficeProfile('')).toBeNull();
  });
});

describe('shapes', () => {
  it('draws the 64 districts small', async () => {
    const [set, ms] = await timed(() => getShapes('BD', { districts: true }));
    console.log(`district shapes: ${ms.toFixed(0)} ms, ${set!.shapes.reduce((s, x) => s + x.d.length, 0)} bytes of path`);
    expect(set!.shapes).toHaveLength(64);
    expect(set!.width).toBeGreaterThan(300);
    expect(set!.height).toBeGreaterThan(set!.width);
    expect(set!.shapes[0].d).toMatch(/^M -?\d+ -?\d+ l/);
    expect(set!.frame).toBeTruthy();
  });

  it('draws the children of a district inside its frame', async () => {
    const set = await getShapes('D-20', { size: 400 });
    expect(set!.shapes.map((s) => s.placeId)).toContain('U-166');
    expect(Math.max(set!.width, set!.height)).toBe(400);
    expect(set!.shapes.reduce((s, x) => s + x.d.length, 0)).toBeLessThan(20_000);
  });

  it('gives nothing for a place without children or an unknown place', async () => {
    const [{ id }] = await sql<{ id: string }[]>`select place_id as id from pub.place where tier = 'union' and parent_id = 'U-166' limit 1`;
    expect((await getShapes(id))!.shapes).toHaveLength(0);
    expect(await getShapes('U-999999')).toBeNull();
  });
});

// Review round 1 (9 Dec 2026): /api/v1/firms/{id} called every contract past its planned finish
// "ongoing" (pub.firm.n_ongoing), while the firm page said "completion not published".
describe('a firm’s contracts in the open API', () => {
  it('count completion not published apart from ongoing, as the firm page does', async () => {
    const { firmJson } = await import('@/app/api/v1/_lib/shapes');
    const [row] = await sql<{ firm_id: string }[]>`
      select r.firm_id::text as firm_id from pub.record r join pub.work w using (work_id)
       where r.kind = 'contract' and r.firm_id is not null and w.stage = 'under_way' and not w.status_published
         and w.planned_completion < current_date - 400 limit 1`;
    const firm = await getFirm(row.firm_id);
    const profile = await getFirmProfile(row.firm_id);
    const json = firmJson(firm!, null, 'http://x', profile!.stages);
    const page = Object.fromEntries(profile!.stages.map((s) => [s.stage, s.n]));
    expect(json.completionUnpublished).toBe(page.completion_unpublished);
    expect(json.completionUnpublished).toBeGreaterThan(0);
    expect(json.ongoing).toBe(page.under_way ?? 0);
  });
});
