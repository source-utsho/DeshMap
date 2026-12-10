// A record's "every field, as published" (record.detail), as the work page and the API show it.
//
// `cancelled_at` is when DeshMap's source first SAW a tender cancelled, not when it was: its first
// run back-filled 6,338 tenders with the same day, 12 August 2026 (docs/DATA.md "Stage and
// overdue"). The build keeps it to work out the day of a cancellation when it can (etl.cancelled_on,
// the work's stage date); shown as a field it read as the day of the cancellation (review round 6:
// "Cancelled: 2026-08-12T17:55:32…" on tenders closed in 2019).
const NOT_PUBLISHED = ['cancelled_at'] as const;

/** The record's fields as the source published them: without what DeshMap's source noted itself. */
export function publishedDetail(detail: Record<string, unknown> | null | undefined): Record<string, unknown> {
  if (!detail) return {};
  const out = { ...detail };
  for (const key of NOT_PUBLISHED) delete out[key];
  return out;
}
