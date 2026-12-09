// The app and the nightly build must use the same thresholds: the build writes `pub.indicator`,
// the app explains the rule and shows the numbers. Reads the live database (no writes).

import { describe, expect, it } from 'vitest';
import { sql } from '../db';
import { ETL_THRESHOLD_NAMES, THRESHOLDS } from './index';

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
