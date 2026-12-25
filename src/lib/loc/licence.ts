// Whose coordinates could be handed on for reuse (docs/LOCATE.md "Licences"). Since card ND1 (owner,
// 24 Dec 2026: nobody gets DeshMap's data in bulk) there is no open file or public API for this to
// gate; the list is kept because it still records which coordinates DeshMap may not pass on, should
// anything ever be offered again. A pin matched to an OpenStreetMap feature takes its coordinates
// from an ODbL database: shown on the site with attribution (open decision 1;
// gz.source.geometry_publishable = false). The LGED survey's points (licence unclear) are not shown
// at all until the owner rules. The Survey of Bangladesh's NSDI points state no reuse licence
// ('nsdi-none', card K2): site-only. A road line found through a renumbered LGED code
// ('lged-renum', card B5b) is LGED's own line, but the match is DeshMap's reading of a code the
// map gives to another number: site-only until the owner moves it to 'lged'. DGHS's facility
// coordinates ('dghs-site', card K2d) are site-only too, by the owner's ruling of 24 Dec 2026: drawn on
// the work's page, never handed on. RHD's own GIS lines ('rhd-gis', card K7: a package's
// stretch, or a km range cut from a road line) are read from RHD's public map service, which states
// no reuse licence: site-only, never handed on. LGED's urban programme drawings ('lgcrrp-mis', card
// LG1: a town engineer's line or point for a scheme, copied once on 25 Dec 2026 before the programme's
// website closed) come from a site that states no licence; by the owner's rule they are a private
// matching aid whose rows never leave DeshMap: drawn on the site, never handed on.

/** `work_place.licence` codes whose geometry may be shown on the site but never handed on. */
export const UNPUBLISHABLE_LICENCES: readonly string[] = ['ODbL-1.0', 'hdx-other', 'nsdi-none', 'lged-renum', 'dghs-site', 'rhd-gis', 'lgcrrp-mis'];

export function geometryPublishable(licence: string | null | undefined): boolean {
  return !licence || !UNPUBLISHABLE_LICENCES.includes(licence);
}

/** The same rule as SQL over a `work_place` row aliased `wp` (through jsonb, so an older pub reads). */
export const PUBLISHABLE_SQL: string = `coalesce(to_jsonb(wp) ->> 'licence', '') not in (${UNPUBLISHABLE_LICENCES.map((l) => `'${l}'`).join(', ')})`;
