# 62 — Card K2d: DGHS facility coordinates as a third list

Branch `k2d-dghs-third-list`, from `main` 559ad54. Nothing applied to the live database: no migration,
no `gz/run.sh`, no build. Everything was dry-run in private schemas (`k2d_*`, holding table copies
only, no view or key on `pub`/`pub_next`; dropped afterwards). The warehouse was read once per
query with the read-only command. The repository holds no coordinates.

## What was built

- **Gazetteer source `dghs_loc`** (`etl/gz/export.sh`, `load.sql`, `run.sh`, `build_feature.sql`,
  `kind_rules.sql` + `test_kind_rules.sql`, `check.sql`): DGHS's facility coordinates
  (`public.dghs_facility_location`, owner 24 Dec 2026 "DGHS coordinates: yes, give read access"), rows
  with `coord_status = 'given'` inside Bangladesh, joined to the DGHS registry (`dghs`) by facility id
  so private facilities stay out. Columns and what was left out: docs/DATA.md. Licence `dghs-site`, not
  publishable: drawn on the site with credit, never in the CC BY file or the API.
- **Point flags** (`gz_next.dghs_point_flag`, cases): fewer than 3 decimals → `coarse_point`
  (`site_ok` false); the same point as another facility → `duplicate_point`; within 30 m of a union,
  upazila or district centroid → `on_place_centre`. A point outside its own registry upazila →
  `admin_conflict` (blocks tier A, as for every source).
- **Two-list rule** (`36_locate.sql`): `dghs_loc` is a list (`etl.m3_point_list`, was ready since K2);
  it is left out of `n_clusters` and `n_list_alike`, so a facility's own DGHS point never makes its
  name "not unique"; the pin is the OpenStreetMap point, else NSDI, else DGHS's. **At a tie between
  clusters, a cluster of DGHS's point alone comes last** (added after the first dry run: 25 works
  whose OpenStreetMap + NSDI pair lost to a lone DGHS point of the same UHC, e.g. Nandail, DGHS's point
  2.1 km from the OSM + NSDI pair).
- UI: licence `dghs-site` unpublishable, credit "DGHS" under hints and in "how this was placed"
  (bn + en), `/data` sources list.

## Measured (dry run, 24 Dec 2026)

**Export.** 15,226 rows `given`, all inside Bangladesh; 13,708 public facilities join the registry
(community clinics 11,902, FWC 1,094, UHC 411, health other 162, hospitals 123, medical colleges 16).
0 swapped lat/lon, 0 with fewer than 3 decimals (454 with 3), 789 on another facility's point, 5
within 30 m of a union centroid and 0 of an upazila one, 2,028 outside their registry upazila.

**Distance to a same-name OpenStreetMap / NSDI point** (3,715 pairs): ≤150 m 70.2%, > 5 km 9.1%
(337); p25/50/75/90 11/28/480/4,421 m. NSDI pairs 72.2% ≤150 m (median 25 m), OSM 46.2% (266 m).
124 of the 337 gross misses lie outside their own registry upazila, against 1 of the 2,608 ≤150 m:
`admin_conflict` catches the far ones, not name noise.

**Gazetteer clusters with DGHS:** DGHS alone 10,157; + NSDI 2,650; + OSM 101; + both 70.

**Step 36, base (main rules, live gz) vs new:**

| | main (base) | with DGHS |
|---|---|---|
| parts at tier A, two lists | 5,374 | 7,697 |
| health parts at tier A | 7,846 | 11,166 |
| health parts with no candidate | 16,524 | 12,310 |
| accepted works (records) | 2,090 (3,830) | 3,062 (5,677) |
| pairs: OSM + NSDI / OSM + DGHS / NSDI + DGHS | 2,090 / – / – | 1,965 / 763 / 335 works |
| one-list A/B works (hints only) | 30,387 | 30,730 |

(Tier and part rows are from the first run; the works rows from the second, with the tie rule.)
Gained 982 works (UHC 698, community clinic 204, hospital 66, FWC 9, medical college 5, 1 school);
975 rest only on DGHS + one other list, 939 are tier A in every part (drawn under `gazetteer_a`), and
**396 have no pin or line live today** (new pins). They sit on 269 distinct points (263 tier A): many
works per UHC. Hand-read sample: all 30 still accepted in the second run. Witness distance for DGHS pairs: median 32 m, p90 87 m, max 145 m. No base pin moved.
Lost 10 works (all UHC; 35 before the tie rule, which got the 25 back) at Daulatkhan (Bhola),
where DGHS's point joins the OSM + NSDI cluster, so records spelled "Doulatkhan" now match it too and
the rule "a feature matched by records naming different institutions is dropped" drops the whole
cluster (25 parts). 14 Shahrasti UHC works (33 parts) the first run gained on an OSM + NSDI pair are not accepted under
the tie rule, as on main (judged tier A, two lists; dropped after judging, cause not traced). Back-test on typed pins: 1 work reaches a two-list point, as before.

`admin_conflict` is not name noise: of DGHS points with a same-name OSM / NSDI point within 150 m,
15 of 1,470 (1.0%) are outside their registry upazila; of those whose namesake is farther, 95 of 702
(13.5%).

**Hand read**, 30 new pins resting on DGHS + one other list (works not accepted on main, no pin or
line live; sampled by hash): **30 right, 0 wrong** (23 distinct facilities; one is tier B and stays
off with `gazetteer_b`). Doubtful ones checked: a "Bhaluka Community Clinic" in Kulia union,
Melandaha (not Bhaluka upazila) — right; an NSDI label "Rangasree … kaligonj" for a point in
Rangasree union, Bakerganj, 10 m from DGHS's — right.

**Gate:** ≥30 new and ≥29 right, so the new pins ride on `gazetteer_a` (no new gate row).

## After merge (the location session)

1. `etl/gz/run.sh` (exports `dghs_loc` read-only, runs the kind cases, swaps).
2. The build (step 36), then read the reconcile checks; expect the counts above.

## Open

- **Daulatkhan**: two spellings of one UHC drop its cluster (10 works lost). A spelling-tolerant
  "different institutions" test (e.g. name similarity ≥ 0.75 instead of exact `dm_norm`) would keep
  them; not changed here (it touches every source).
- **Coordinates lost at gross misses**: 337 DGHS points are more than 5 km from a same-name OSM/NSDI
  point. They cannot pin alone (one list), but a one-list match becomes a step-51 hint (one-list A/B
  works +343), and a hint may draw its point. Not checked here whether step 51 should draw DGHS-only
  hint points; worth a ruling (and a list of the far points for DGHS later).
- 454 points with 3 decimals (about 100 m) are allowed; they can only pin when a second list agrees
  within 150 m.
