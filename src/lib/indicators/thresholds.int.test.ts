// The app and the nightly build must use the same thresholds: the build writes `pub.indicator`,
// the app explains the rule and shows the numbers. Reads the live database (no writes).

import { describe, expect, it } from 'vitest';
import { sql } from '../db';
import { ETL_THRESHOLD_NAMES, isRateOrHire, THRESHOLDS } from './index';

describe('indicator thresholds', () => {
  it('equal etl.threshold() in the database the build uses', async () => {
    for (const [key, name] of Object.entries(ETL_THRESHOLD_NAMES) as [keyof typeof THRESHOLDS, string][]) {
      const [row] = await sql<{ v: string | null }[]>`select etl.threshold(${name})::text as v`;
      expect(row.v, name).not.toBeNull();
      expect(Number(row.v), name).toBe(THRESHOLDS[key]);
    }
  });

  it('equal the thresholds written into the indicators of the live pub', async () => {
    const rows = await sql<{ code: string; detail: Record<string, unknown> }[]>`
      select distinct on (code) code, detail from pub.indicator where code in ('single_bidder', 'far_from_estimate', 'dominant_firm') order by code, work_id`;
    for (const { code, detail } of rows) {
      if (code === 'single_bidder') expect(Number(detail.threshold)).toBe(THRESHOLDS.singleBidderBids);
      if (code === 'far_from_estimate') expect(Number(detail.threshold)).toBe(THRESHOLDS.farFromEstimateShare);
      if (code === 'dominant_firm') {
        expect(Number(detail.threshold_share)).toBe(THRESHOLDS.dominantFirmShare);
        expect(Number(detail.threshold_contracts)).toBe(THRESHOLDS.dominantFirmMinContracts);
      }
    }
  });
});

// The work page leaves the estimate comparison out where the build leaves far_from_estimate out
// (review round 1, 9 Dec 2026): the app's words must be the build's.
describe('rate, hire and framework contracts', () => {
  it('are read alike by the app and by etl.is_rate_or_hire', async () => {
    const titles = [
      'Procurement of Diet',
      'Framework agreement for supply of medicine',
      'Hiring of vehicle on monthly basis',
      'Outsourcing of cleaning services',
      'Supply of skilled labour',
      'Linen washing for the hospital',
      'Construction of 4 storied academic building',
      'Periodic maintenance of Aral bazar road',
      'Supply of furniture for Rajshahi Medical College',
      'Repair of generator',
      'Security services for the office, per month',
      'Rate contract for stationery',
    ];
    const rows = await sql<{ t: string; v: boolean }[]>`select t, etl.is_rate_or_hire(t) as v from unnest(${titles}::text[]) t`;
    for (const row of rows) expect(isRateOrHire(row.t), row.t).toBe(row.v);
    expect(rows.filter((r) => r.v).length).toBeGreaterThan(4);
  });
});
