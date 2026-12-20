// Open reports (docs/SPEC.md §8 "Open report", docs/DESIGN.md "Capture and Find it"): photos of
// something that matches no work, sent after "None of these". Where it is, as the phone worked it
// out: the union, pourashava or city corporation it was in (always: the report is listed on that
// place's page) and the LGED road it was on, when it was on one. The position itself stays on the
// phone unless the person turns "Also send my exact position" on; even then only moderators see it,
// and it is cleared at their decision. Pure; safe in the browser.

import { mediaAccess, type ContributionStatus, type MediaAccess } from './rules';

/** The tiers an open report may belong to: the finest the outline files have (src/components/live/area.ts). */
export const OPEN_REPORT_TIERS = ['union', 'pourashava', 'city_corporation'] as const;

const AREA_PLACE_ID = /^(UN|PS|CC)-[A-Za-z0-9_-]{1,60}$/;
const ROAD_CODE = /^[A-Za-z0-9_-]{1,40}$/;

/** A union (UN-), pourashava (PS-) or city corporation (CC-) id: equal to the check on app.contribution.place_id. */
export function isAreaPlaceId(value: unknown): value is string {
  return typeof value === 'string' && AREA_PLACE_ID.test(value);
}

/** An LGED road code as pub.road has them (equal to the check on app.contribution.road_code). */
export function isRoadCode(value: unknown): value is string {
  return typeof value === 'string' && ROAD_CODE.test(value);
}

/**
 * How rough an attached position may be (metres). Beyond this the phone does not know where it is
 * better than its union does, and the switch is not offered.
 */
export const OPEN_POSITION_MAX_ACCURACY_METRES = 1000;

/** Whether "Also send my exact position" is offered for this fix (the server holds the same bound). */
export function canAttachPosition(fix: { accuracy: number } | null): boolean {
  return fix !== null && Number.isFinite(fix.accuracy) && fix.accuracy >= 0 && fix.accuracy <= OPEN_POSITION_MAX_ACCURACY_METRES;
}

/** Approved open reports listed on a road or place page at most (with the total). */
export const OPEN_REPORTS_LISTED = 5;
/** Per road in a road tile (/api/roads), at most. */
export const OPEN_REPORTS_PER_ROAD = 3;

export interface OpenWhere {
  placeId: string;
  roadCode: string | null;
}

/**
 * What an open report says about where it is: the place the phone is in, and the road it is on when
 * the person kept one. Null when the phone does not know its union, pourashava or city corporation
 * (no position yet, or outside every outline): then it cannot be sent, because it would be listed
 * nowhere.
 */
export function openReportWhere(area: { placeId: string; tier: string } | null, road: { code: string } | null): OpenWhere | null {
  if (!area || !(OPEN_REPORT_TIERS as readonly string[]).includes(area.tier) || !isAreaPlaceId(area.placeId)) return null;
  return { placeId: area.placeId, roadCode: road && isRoadCode(road.code) ? road.code : null };
}

/** What leaves the phone with an open report, in the order the screen lists it. */
export type OpenSent = 'photo' | 'shows' | 'road' | 'place' | 'position' | 'photoPlace';
/** What stays on the phone, said as plainly. */
export type OpenKept = 'position' | 'photoPlace';

/**
 * The "What will be sent" box: what goes and what stays. The photo (with its before / during / after
 * tag) and what it shows always go; the road only when one is kept; the place always; the exact
 * position only when the switch is on. A place stored in the photo goes only when its own switch is
 * on (`photoPlace: 'kept'`), and is said to stay only when the photo had one.
 */
export function openReportLeaves(input: { road: boolean; position: boolean; photoPlace: 'none' | 'removed' | 'kept' }): { sent: OpenSent[]; kept: OpenKept[] } {
  const sent: OpenSent[] = ['photo', 'shows'];
  const kept: OpenKept[] = [];
  if (input.road) sent.push('road');
  sent.push('place');
  if (input.position) sent.push('position');
  else kept.push('position');
  if (input.photoPlace === 'kept') sent.push('photoPlace');
  else if (input.photoPlace === 'removed') kept.push('photoPlace');
  return { sent, kept };
}

/** A contribution id as the page's address carries it (a positive bigint, as the API takes it). */
export function isOpenReportId(value: string): boolean {
  return /^[1-9]\d{0,15}$/.test(value);
}

/** `/open-report/<id>`: the report's own page. */
export function openReportPath(id: string | number): string {
  return `/open-report/${id}`;
}

/**
 * Who may see an open report (its page, its photos): the same rule as every contribution's photos.
 * Approved: everyone. Otherwise its author (not after they withdrew it) and moderators only.
 */
export function openReportAccess(r: { status: ContributionStatus; isAuthor: boolean; isAdmin: boolean }): MediaAccess {
  return mediaAccess({ contributionStatus: r.status, removed: false, isAuthor: r.isAuthor, isAdmin: r.isAdmin });
}
