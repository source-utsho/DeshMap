// Citizens' answers about a work's sites, applied to the places the work page shows (docs/LOCATE.md
// "Method 8"): each pin or road line gets its key and its tally; while the gate citizen_confirm is
// open, a site two people confirmed gets the basis "confirmed" and a site two people said is wrong is
// hidden (the work falls back to its other places). Read live from `app` on every page view, the
// way approved citizen pins are; the nightly build applies the same outcome to `pub`
// (etl/build/hooks/site_confirm.sql), so the map's tiles follow at the next build.

import 'server-only';
import type { Sql } from '../db';
import { sql as defaultSql } from '../db';
import type { WorkPlace } from '../data/works';
import { placeKey, tallyVotes, type SiteOutcome } from './confirm';
import { confirmGateOpen, siteVotes } from './store';

export interface SiteConfirmState {
  yes: number;
  no: number;
  notSure: number;
  outcome: SiteOutcome;
}

/** The key of one of the work page's places (null: not a site). */
export function keyOfPlace(p: Pick<WorkPlace, 'precision' | 'geometry' | 'roadCode' | 'featureId' | 'stretch' | 'source'>, citizenId?: string | null): string | null {
  const point = p.geometry?.type === 'Point' ? (p.geometry.coordinates as [number, number]) : null;
  return placeKey({ precision: p.precision, featureId: p.featureId ?? null, roadCode: p.roadCode, stretch: p.stretch ?? null, point, citizenId: citizenId ?? null });
}

/**
 * The places with their keys and tallies; while the gate is open, confirmed ones marked and
 * disputed ones taken out (`hidden` counts them).
 */
export async function withSiteAnswers(places: WorkPlace[], recordIds: string[], db: Sql = defaultSql): Promise<{ places: WorkPlace[]; hidden: number; gateOpen: boolean }> {
  if (!places.some((p) => p.placeKey)) return { places, hidden: 0, gateOpen: false };
  let votes: Awaited<ReturnType<typeof siteVotes>>;
  let gateOpen: boolean;
  try {
    [votes, gateOpen] = await Promise.all([siteVotes(recordIds, db), confirmGateOpen(db)]);
  } catch (error) {
    // A database without migration 142 yet (app.site_vote missing): the page shows the places as
    // they are rather than failing. Anything else is a real error.
    if ((error as { code?: string }).code === '42P01') return { places, hidden: 0, gateOpen: false };
    throw error;
  }
  const tally = tallyVotes(votes);
  let hidden = 0;
  const out: WorkPlace[] = [];
  for (const p of places) {
    const t = p.placeKey ? tally.get(p.placeKey) : undefined;
    const confirm: SiteConfirmState | null = t ? { yes: t.yes, no: t.no, notSure: t.notSure, outcome: t.outcome } : null;
    if (gateOpen && confirm?.outcome === 'disputed') {
      hidden++;
      continue;
    }
    out.push({ ...p, confirm, ...(gateOpen && confirm?.outcome === 'confirmed' ? { basis: 'confirmed' as const } : {}) });
  }
  return { places: out, hidden, gateOpen };
}
