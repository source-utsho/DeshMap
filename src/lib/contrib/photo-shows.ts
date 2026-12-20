// What a photo shows, as the person taps it right after the shutter (docs/DESIGN.md "Capture and
// Find it"): one of five plain kinds. The tap narrows the works the capture flow offers to the work
// types that kind can be (pub.work.work_type, docs/DATA.md §4), and is stored with the photo set for
// moderators (app.contribution.photo_shows, migration 143). Pure; safe in the browser.
//
// The filter only hides a work whose type is known to be of another kind: a work whose title names
// no object ("other", "repair_maintenance") or has no type at all is never hidden, and "something
// else" hides nothing, so a tap can never hide the work the photo is of when its type is unknown.

import { isWorkType, type WorkType } from '../i18n';

/** The order they are offered in. Equal to the check on app.contribution.photo_shows (tested). */
export const PHOTO_SHOWS = ['road', 'bridge_culvert', 'drain', 'building', 'other'] as const;
export type PhotoShows = (typeof PHOTO_SHOWS)[number];

export function isPhotoShows(value: unknown): value is PhotoShows {
  return typeof value === 'string' && (PHOTO_SHOWS as readonly string[]).includes(value);
}

// Drains are classified water_sanitation (drain, sewer, ড্রেন, নালা) or, for drainage canals and khals,
// irrigation_embankment (etl/build/00_rules.sql). Mosques, temples, markets are buildings to a passer-by.
const WORK_TYPES_OF: Record<Exclude<PhotoShows, 'other'>, ReadonlySet<WorkType>> = {
  road: new Set(['road']),
  bridge_culvert: new Set(['bridge_culvert']),
  drain: new Set(['water_sanitation', 'irrigation_embankment']),
  building: new Set(['building_education', 'building_health', 'building_other', 'religious_community', 'market_ghat']),
};

/** Work types that name no object: the tap cannot rule them out. */
const NO_OBJECT: ReadonlySet<WorkType> = new Set(['other', 'repair_maintenance']);

/**
 * Whether a work of `workType` can be what a photo tapped as `shows` is of. No tap, "something
 * else", no type, an unknown type or a type that names no object: always yes.
 */
export function photoShowsWork(shows: PhotoShows | null, workType: string | null | undefined): boolean {
  if (shows === null || shows === 'other') return true;
  if (!isWorkType(workType) || NO_OBJECT.has(workType)) return true;
  return WORK_TYPES_OF[shows].has(workType);
}
