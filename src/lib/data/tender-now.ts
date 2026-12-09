// Kept out of the glossary, which the map route's first load carries: only the server needs it.

import type { StageKey } from '../i18n/glossary';

/**
 * An open tender whose closing day (Dhaka) has passed is closed, whatever `work.stage` says until the
 * next hourly refresh (review round 4: "Tender open" beside "Closed 9 December 2026 · yesterday").
 * By the day, as the map's open layer and the feed's open section count (closing today or later).
 */
export function tenderStageNow(stage: StageKey, closesAt: string | null | undefined, today: string): StageKey {
  if (stage !== 'tender_open' || !closesAt) return stage;
  const t = Date.parse(closesAt);
  if (Number.isNaN(t)) return stage;
  // Dhaka keeps UTC+6 all year.
  const closingDay = new Date(t + 6 * 3_600_000).toISOString().slice(0, 10);
  return closingDay < today ? 'tender_closed' : stage;
}
