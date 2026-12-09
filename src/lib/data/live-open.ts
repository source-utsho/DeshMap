// The place page's open tenders, counted now (review round 4): `place_summary.n_tender_open` and
// the stage chart are fixed when `pub` is built, while the map and the feed count "closing today or
// later" at request time, so between builds the page said 4,547 where the map said 4,546.

import type { PlaceSummary, StatRow } from './places';

/**
 * The summary and stage rows with the open-tender count the map gives now; the tenders that closed
 * since the build move to "tender closed". `nOpenNow` null (the map's counts could not be read):
 * both as built.
 */
export function withLiveOpenTenders<S extends Pick<PlaceSummary, 'nTenderOpen'>>(
  summary: S | null,
  byStage: StatRow[],
  nOpenNow: number | null,
): { summary: S | null; byStage: StatRow[] } {
  if (nOpenNow === null) return { summary, byStage };
  const open = byStage.find((r) => r.key === 'tender_open');
  const closedSince = open ? Math.max(0, open.n - nOpenNow) : 0;
  let rows = byStage.map((r) => {
    if (r.key === 'tender_open') return { ...r, n: nOpenNow };
    if (r.key === 'tender_closed') return { ...r, n: r.n + closedSince };
    return r;
  });
  if (closedSince > 0 && !rows.some((r) => r.key === 'tender_closed')) {
    rows.push({ key: 'tender_closed', n: closedSince, nOverdue: 0, nCompletionUnpublished: 0, nPlanStale: 0, taka: null });
  }
  rows = rows.filter((r) => r.n > 0).sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
  return { summary: summary ? { ...summary, nTenderOpen: nOpenNow } : summary, byStage: rows };
}
