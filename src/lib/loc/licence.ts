// Whose coordinates may go into DeshMap's open files (docs/LOCATE.md "Licences"). A pin matched to
// an OpenStreetMap feature takes its coordinates from an ODbL database: shown on the site with
// attribution, but left out of the CC BY bulk / OCDS file and the public API until the owner decides
// (open decision 1; gz.source.geometry_publishable = false). The LGED survey's points (licence
// unclear) are not shown at all until the owner rules, and never published. The Survey of
// Bangladesh's NSDI points state no reuse licence ('nsdi-none', card K2): site-only on the private
// preview, never in the open files. A road line found through a renumbered LGED code
// ('lged-renum', card B5b) is LGED's own line, but the match is DeshMap's reading of a code the
// map gives to another number: site-only until the owner moves it to 'lged'. DGHS's facility
// coordinates ('dghs-site', card K2d) are site-only too, by the owner's ruling of 24 Dec 2026: drawn on
// the work's page, never in the bulk file. RHD's own GIS lines ('rhd-gis', card K7: a package's
// stretch, or a km range cut from a road line) are read from RHD's public map service, which states
// no reuse licence: site-only, never in the open files.

/** `work_place.licence` codes whose geometry stays out of the open files. */
export const UNPUBLISHABLE_LICENCES: readonly string[] = ['ODbL-1.0', 'hdx-other', 'nsdi-none', 'lged-renum', 'dghs-site', 'rhd-gis'];

export function geometryPublishable(licence: string | null | undefined): boolean {
  return !licence || !UNPUBLISHABLE_LICENCES.includes(licence);
}

/** The same rule as SQL over a `work_place` row aliased `wp` (through jsonb, so an older pub reads). */
export const PUBLISHABLE_SQL: string = `coalesce(to_jsonb(wp) ->> 'licence', '') not in (${UNPUBLISHABLE_LICENCES.map((l) => `'${l}'`).join(', ')})`;
