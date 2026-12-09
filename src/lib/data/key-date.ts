// Which date a card shows (docs/SPEC.md §2 "key date"). One rule, used by the data layer and by
// tests; the words that go with it are stageDateLabel() in the glossary. Isomorphic.

import type { StageKey } from '../i18n/glossary';

export interface WorkDates {
  /** timestamptz, ISO */
  closesAt: string | null;
  /** "YYYY-MM-DD" from here on */
  stageAt: string | null;
  signedAt: string | null;
  plannedCompletion: string | null;
  /** The overdue indicator's due date (a later status end is an extension); falls back to plannedCompletion. */
  overdueDue?: string | null;
  /**
   * The latest end a current 'Ongoing' status gives (`work.status_end`): later than the planned
   * finish when the contract was extended.
   */
  statusEnd?: string | null;
}

/**
 * planned → when the tender is expected (the plan's date) · tender open / closed → closing time ·
 * under way, completion not published → planned finish · overdue → the date it was due (the later
 * of the planned finish and the end a current status gives: the same date the story and the
 * indicator say; review round 1, 9 Dec 2026) · under way → the same: the later of the planned
 * finish and a current status's end (review round 2: a card said "was due 28 June 2026" where the
 * page said "due 31 May 2027") · completed → when it finished ·
 * cancelled → when, if known. Null when the source did not publish that date: a card then shows
 * no date rather than a different one under the wrong label.
 */
export function keyDate(stage: StageKey, d: WorkDates): string | null {
  switch (stage) {
    case 'planned':
      return d.stageAt;
    case 'tender_open':
    case 'tender_closed':
      return d.closesAt;
    case 'overdue':
      return d.overdueDue ?? d.plannedCompletion;
    case 'under_way':
      return d.statusEnd && (!d.plannedCompletion || d.statusEnd > d.plannedCompletion) ? d.statusEnd : d.plannedCompletion;
    case 'completion_unpublished':
      return d.plannedCompletion;
    case 'completed':
    case 'cancelled':
      return d.stageAt;
  }
}
