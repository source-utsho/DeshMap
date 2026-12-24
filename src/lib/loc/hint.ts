// "The title names this place" (card PH, docs/LOCATE.md tier C): a work whose title names an
// institution that the open lists may hold, shown on its page as a possibility, never as its place.
// The work keeps its shaded union or upazila and its badge (CLAUDE.md "Location honesty"); the hint
// only names the place, and draws it on the mini-map when the visitor asks, as a place marker that is
// not a work pin. Rows come from pub.place_hint (etl/build/51_place_hint.sql).

/** One row of pub.place_hint, as the data layer reads it. */
export interface HintRow {
  part: number;
  nParts: number;
  phrase: string;
  nPlaces: number;
  rank: number;
  featureId: string;
  source: string;
  kind: string;
  name: string;
  nameBn: string | null;
  unionName: string | null;
  upazilaName: string | null;
  /** [lon, lat]; only where the place's licence lets the site show it (step 51). */
  point: [number, number] | null;
  /** Another work's anchor record id, for a place known from that work's typed pin. */
  otherWork: string | null;
}

export interface HintPlace {
  featureId: string;
  source: string;
  name: string;
  /** "Union, Upazila" as the list words it; null when it says neither. */
  where: string | null;
  point: [number, number] | null;
  otherWork: string | null;
}

export interface PlaceHint {
  part: number;
  phrase: string;
  /** How many places share a similar name (the list holds them only up to HINT_LIST_MAX). */
  nPlaces: number;
  places: HintPlace[];
}

/** More places than this with a similar name: say how many, list none (one of many is no help). */
export const HINT_LIST_MAX = 3;

/** Never a point for another work's pin: the page links to that work instead of drawing it. */
const LINK_ONLY_SOURCES = new Set(['deshmap_pin']);

function placeOf(r: HintRow, lang: 'bn' | 'en'): HintPlace {
  const linkOnly = LINK_ONLY_SOURCES.has(r.source);
  const where = [r.unionName, r.upazilaName].filter((s): s is string => !!s && s.trim() !== '');
  return {
    featureId: r.featureId,
    source: r.source,
    name: (lang === 'bn' && r.nameBn) || r.name,
    where: where.length ? [...new Set(where)].join(', ') : null,
    point: linkOnly ? null : r.point,
    otherWork: linkOnly ? r.otherWork : null,
  };
}

/** The hints of one work, one per institution its title names, in the title's order; best name first. */
export function placeHints(rows: HintRow[], lang: 'bn' | 'en'): PlaceHint[] {
  const byPart = new Map<number, HintRow[]>();
  for (const r of rows) byPart.set(r.part, [...(byPart.get(r.part) ?? []), r]);
  return [...byPart.entries()]
    .sort(([a], [b]) => a - b)
    .map(([part, rs]) => {
      const sorted = [...rs].sort((a, b) => a.rank - b.rank || (a.featureId < b.featureId ? -1 : 1));
      // The count the words say must agree with the list: when fewer rows came than the count
      // promises for a list (a place lost on the way), the rows are the count.
      const said = Math.max(sorted[0].nPlaces, sorted.length);
      const nPlaces = sorted.length < Math.min(said, HINT_LIST_MAX) ? sorted.length : said;
      return {
        part,
        phrase: sorted[0].phrase,
        nPlaces,
        places: nPlaces > HINT_LIST_MAX ? [] : sorted.slice(0, HINT_LIST_MAX).map((r) => placeOf(r, lang)),
      };
    });
}

/** The place the visitor asked to see (`?place=`), if it is one of the hints' and has a point; else null. */
export function chosenPlace(hints: PlaceHint[], featureId: string | null | undefined): HintPlace | null {
  if (!featureId) return null;
  for (const h of hints) for (const p of h.places) if (p.featureId === featureId && p.point) return p;
  return null;
}

/**
 * The credit a shown place's position carries, by its source: OpenStreetMap's (ODbL), or the Survey
 * of Bangladesh's for an NSDI point (no reuse licence stated: shown on the site only, with its maker
 * named), DGHS's for a health facility's own coordinates (site-only, card K2d). Null: nothing
 * marked, or a source whose point is not drawn.
 */
export function placeCredit(place: HintPlace | null): 'osm' | 'nsdi' | 'dghs_loc' | null {
  if (!place?.point) return null;
  return place.source === 'osm' || place.source === 'nsdi' || place.source === 'dghs_loc' ? place.source : null;
}

/** Which sentence leads the hint: one place, a short list, or only a count. */
export function hintCase(h: Pick<PlaceHint, 'nPlaces' | 'places'>): 'one' | 'some' | 'many' {
  if (h.places.length === 0) return 'many';
  return h.places.length === 1 ? 'one' : 'some';
}
