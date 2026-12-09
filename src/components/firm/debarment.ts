// What the firm page says about the e-GP debarment list. The list is matched to firms by name
// (it carries no account number), so the page says "a firm of this name", and says how sure the
// match is (docs/DATA.md "firm"). Pure; tested in debarment.test.ts.

import type { Debarment } from '@/lib/data/firms';

export type DebarmentStatus =
  /** In force today, and the match is by name and district, or by a name no other firm has. */
  | 'debarred'
  /** In force today, but only the name matches and other firms share it. */
  | 'name_in_force'
  /** Listed before; nothing in force today. */
  | 'past'
  /** Not on the list. */
  | 'none';

/** In force on `today` ("YYYY-MM-DD") by its own dates where it has both; else as the build said. */
export function inForce(entry: Pick<Debarment, 'from' | 'to' | 'inForce'>, today: string): boolean {
  if (entry.from && entry.to) return entry.from <= today && today <= entry.to;
  return entry.inForce;
}

/** A match that can stand for this firm: name and district, or a name only this firm carries. */
export function isFirmMatch(entry: Pick<Debarment, 'match' | 'firmsWithThisName'>): boolean {
  return entry.match === 'name_and_district' || entry.firmsWithThisName === 1;
}

export function debarmentStatus(entries: readonly Debarment[], today: string): DebarmentStatus {
  if (entries.length === 0) return 'none';
  const current = entries.filter((e) => inForce(e, today));
  if (current.some(isFirmMatch)) return 'debarred';
  if (current.length > 0) return 'name_in_force';
  return 'past';
}

/** Entries in force first (the firm's own match before name-only ones), then the latest first. */
export function orderEntries(entries: readonly Debarment[], today: string): Debarment[] {
  const rank = (e: Debarment) => (inForce(e, today) ? (isFirmMatch(e) ? 0 : 1) : 2);
  return [...entries].sort((a, b) => rank(a) - rank(b) || (b.from ?? '').localeCompare(a.from ?? '') || (b.to ?? '').localeCompare(a.to ?? ''));
}
