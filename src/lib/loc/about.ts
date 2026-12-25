// "About here" (docs/specs/about-here/SPEC.md; owner, 25 Dec 2026): the constants and the words'
// keys the map, the pages and the data layer share. A marker shows the institution two independent
// readers agreed on, at the point of the only list that places it. It is not a precision level: the
// work keeps its shaded place and its badge. Isomorphic.

/** The gate of app.loc_gate the markers wait for (migration 312). */
export const ABOUT_GATE = 'agent_site_about';

/** Markers show from this zoom (the union tier, SPEC decision D3). */
export const ABOUT_MIN_ZOOM = 12;

/** The radius on the ground of the soft disc drawn round a chosen marker (SPEC decision D2). */
export const DISC_M = 1000;

/** The lists whose own point may carry a marker. Never another work's pin, never LGED's survey. */
export const ABOUT_LISTS = ['nsdi', 'osm', 'dghs_loc'] as const;
export type AboutList = (typeof ABOUT_LISTS)[number];

export function isAboutList(value: unknown): value is AboutList {
  return typeof value === 'string' && (ABOUT_LISTS as readonly string[]).includes(value);
}

/** Message keys of a list: its short name, its long name and the credit its licence asks for. */
export interface AboutListKeys {
  short: `loc.about.list.short.${AboutList}`;
  long: `loc.about.list.long.${AboutList}`;
  credit: `loc.about.credit.${AboutList}`;
}

/** Null for a list that never gives a marker: no name and no credit is made up for it. */
export function aboutListKeys(list: string): AboutListKeys | null {
  if (!isAboutList(list)) return null;
  return { short: `loc.about.list.short.${list}`, long: `loc.about.list.long.${list}`, credit: `loc.about.credit.${list}` };
}
