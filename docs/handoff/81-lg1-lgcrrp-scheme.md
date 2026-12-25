# 81 — Card LG1: LGED's urban schemes, the engineers' own drawings (method 11, gate closed)

Branch `lg1-lgcrrp-scheme` from `origin/main` at `33bc681`. The warehouse holds `public.lgcrrp_scheme`
since 25 Dec 2026 06:41 (7,945 schemes of LGED's urban programme, LGCRRP, frozen: the site closes on
31 Dec 2026). This card copies it into `src` and adds method 11, which draws, under the matching work,
each scheme drawing that passes the three-part check. **The gate `lgcrrp_scheme` stays closed**: no
row is drawn until a read of 200 pairs passes.

## What changed

- **Copy.** `etl/export/lgcrrp_scheme.sql`, `etl/load/lgcrrp_scheme.sql`, a line in
  `etl/lib/objects.tsv`. Columns: docs/DATA.md §2 (left out: the site's status codes, the text forms of
  amount and length, the first-vertex and box columns, bookkeeping). The GeoJSON becomes `line_geom`
  (MultiLineString) and `marker_geom` (MultiPoint) after the copy; index on the package name in
  capitals without spaces. Copied every night (one plain COPY of 7,945 rows, about 5 MB gzipped).
- **Rules** (`etl/build/00_rules.sql`, cases in `etl/build/test_rules.sql`, 39 of them):
  `etl.lgcrrp_key` (package number → prefix, town, year, kind, number, suffix),
  `etl.lgcrrp_prefix_ok`, `etl.lgcrrp_length_ok`, `etl.lgcrrp_test_points`, `etl.lgcrrp_verdict`,
  `etl.lgcrrp_photo_tier`. `etl.lgcrrp_key` was compared with the hand-over's Python parser on every
  distinct package string of both sides (183,605: the copy's and every `pub.record.package_no` the
  step's cheap filter keeps): **identical on all**.
- **Step** `etl/build/37_lgcrrp.sql` (sorts after `37_compound`, before `37_loc_agent` and
  `37_rhd`; `build.sh` finds it by its name, so no line there). Writes `bld.lgcrrp_*` and, only while
  the gate is on, rows to `bld.record_place` (evidence and method `lgcrrp_scheme`, source
  `lgcrrp_mis`, licence `lgcrrp-mis`, `feature_id` `lgcrrp:<scheme_id>`). Skips itself when
  `src.lgcrrp_scheme` is not copied yet. Variables `b`, `pn`, `sx` for a private run.
- **Gate**: `db/migrations/310_lgcrrp_scheme_gate.sql` (next free in 300-349 after 309; open PRs #28
  and #31 add none in that range): `method_no` up to 11, row `lgcrrp_scheme` closed, threshold
  `{"test":"hand_read_200","precision":0.95,"wilson_lo":0.92,"n_min":200,"tiers":["A"],…}`.
  **Not applied** (the ship step applies it).
- `etl/build/loc_gate_eval.sh` now judges `wilson_lo` when a threshold names it (before, it judged
  only precision, `n_min` and `typed_conflict_max`). Only stricter: `gazetteer_b` and `agent_site`
  name `wilson_lo` but are recorded by their own scripts.
- `etl/build/lgcrrp_sample.sql`: the gate's seeded read (below).
- `src/lib/loc/how.ts` (`LgcrrpSchemeHow`, `parseHow`, `howLine` → `lgcrrpLine`), words
  `loc.how.lgcrrp.*` (bn, en), `src/lib/loc/licence.ts` (`lgcrrp-mis` in `UNPUBLISHABLE_LICENCES`),
  tests in `how.test.ts` and `licence.test.ts`. Basis `typed` (as RHD's: the source's own drawing of
  the record's own package).
- Docs: LOCATE.md (method table, "Method 11", gates, evidence codes, licences), DATA.md (§2, the
  location table, "Other sources"), SOURCE.md (the table and its traps), ARCHITECTURE.md (migration
  310).

## What the step does about works already drawn

As step 37_rhd: a work with a P1/P2 row from any of its records in `bld.record_place` when the step
runs (steps 30-37 before it: typed pins, cited roads, gazetteer and compound pins) is left as it is
(`record_has_pin_or_line`, counted, not drawn). Method 9's `road_named` lines come later (step 52) and
draw only works with no P1/P2, so an engineer's scheme line takes precedence over a road the title
names: of the hand-over's 7 "drawn today" works, 6 are method-9 lines (this method would draw them
instead) and 1 a compound pin (left as it is).

Also refused after the three parts: a work whose records match two copied packages
(`lgcrrp_records_differ`, none today), a purchase (`purchase`, as 37_rhd: 23 drawings of 20 works,
15 street-light extensions typed as goods, 4 bus-terminal works typed as vehicles, 1 Covid-19 equipment purchase), a
marker-only scheme with several markers (`lgcrrp_several_markers`: 87 drawings; a P1 pin is one
point), a lone marker within 30 m of a place's centre (`point_on_place_centre`, rule 3: none today), a "line" of repeated points with no length
(`lgcrrp_line_empty`: 1).
Shared drawings (one geometry under two packages): none among the passing.

## Dry run (25 Dec 2026, about 07:00-07:30 Dhaka)

One read-only warehouse export (the export file above, through the documented command, 5-min
timeout) into `lg1_src.lgcrrp_scheme`; the step run against live `pub` read-only (`-v pn=pub`), the
new rules in `pg_temp` (never in `etl`: that would change the live rules' md5), outputs in `lg1_out`
(plain tables only; `bld.record_place`, `place_up`, `place_centre` rebuilt there from `pub` for the
candidate works; `pub.record_place` has no office district, so `differs_from_office` was not
exercised). The pub was the 04:28 swap the hand-over measured. The step took about 15 s (11.5 s of it
reading package numbers of 341,911 records).

| | Hand-over | Dry run |
|---|---|---|
| Copied package keys | 2,880 | 2,880 |
| Packages matched (all tiers) | 2,637 | 2,637 (exact 2,549, kind missing 20, town spelling 68 of which 51 with the amount agreeing) |
| Packages matched, used (amount check) | not stated | 2,620 |
| Works matched | 2,770 | 2,770 (the same works) |
| Matched drawings | 7,244 | 7,244 (the same pairs) |
| Drawings passing the three parts | 6,417 | 6,306 |
| Works with a passing drawing | 2,472 | 2,435 |
| … not drawn today | 2,465 | 2,434 at step 37 (1 has a compound pin; the hand-over's 6 method-9 lines are not drawn yet at step 37) |
| Passing, tier A / B / C / D | 4,885 / 775 / 478 / 279 | 4,803 / 767 / 465 / 271 |
| **Would draw with the gate open (tier A, after the rules above)** | | **4,729 drawings (4,474 lines P2, 255 lone markers P1) in 1,998 works, 1,996 of them with no pin or line in today's pub** |
| Passing but not drawn by default: tier B / C / D | | 741 / 456 / 268 drawings |

Refusals among the 7,244 (all tiers): outside the upazila 457, no upazila 234, not ticked correct 124,
length differs 121, several markers 87, purchase 23, outside Bangladesh's box 2, already drawn 1, a line
of repeated points with no length 1 (`lgcrrp_line_empty`, scheme 118, tier A).

**Every difference, pair by pair against `pair_verdicts.tsv`** (6,279 pass on both sides, 800 fail
on both):

| Cause | Pairs (works) | Tiers |
|---|---|---|
| Lost: the work's records name a Sadar upazila at step 37; step 40 later moves the work to the pourashava's own upazila (the "text never says Sadar" rule), which is the `pub.work.upazila_id` the hand-over tested | 137 (46) | A 105, B 10, C 11, D 11 |
| Lost: a stated "150 Kilometer" (the warehouse makes it 150,000 m; the hand-over read 150 m) against a 151 m drawing | 1 (1) | C |
| Gained: a work whose records name two upazilas; the hand-over tested `pub.work.upazila_id` (the first by `same_key`), this step the one of the two that holds every point | 21 (9) | A 17, B 1, C 1, D 2 |
| Gained: stated lengths in Kilometer (2.83 km and the like) that the hand-over compared as metres | 6 (6) | A 5, B 1 |
| Tier only (both pass): distance method (spheroid against a flat projection) at 100 m and 500 m (3), and one scheme whose photo lies on a one-point line the warehouse dropped (0 m there, 112 m here) | 4 | A→C 1, C→A 2, C→D 1 |

6,417 − 138 + 27 = 6,306; works 2,472 − 46 + 9 = 2,435; tier A 4,885 − 105 + 22 − 1 + 2 = 4,803.

## The gate's read (not run, nothing recorded)

`etl/build/lgcrrp_sample.sql` (variables `b`, `pn`, `gzs`, `n` = 200, `seed` =
`lg1-lgcrrp-read-20261225`): the would-draw pairs (status `lgcrrp_scheme`, a tier the threshold
names) ordered by `md5(seed:anchor_record_id:scheme_id)` (the anchor record is stable, a build's work
id is not), first `n`, kept as `:b.lgcrrp_sample`. Columns: work title, office, value, the record's
package number, the upazila tested; scheme name, town, district, package number as the site gives
it, sector, sub-sector, work type, line or marker, stated and drawn metres and their ratio; the three
checks; photo positions, nearest and farthest metres, tier; match tier; the nearest LGED road
(500 m) and gazetteer place (300 m), by name and metres; empty `reader_answer`, `reader_note`. No
coordinate. DeshMap holds no OpenStreetMap road lines (gz has OSM points, outlines and crossings
only), so the road column is LGED's.

Bar: ≥ 95% and Wilson lower bound ≥ 92%, unclear counted as no. With 200 read the Wilson bound is the
binding part: **192 of 200** (0.96, lower bound 0.923); 191 gives 0.917 and fails. Record:
`etl/build/loc_gate_eval.sh lgcrrp_scheme hand_read_200 200 <hits> "<note>" '{"seed":"…","sample":"bld.lgcrrp_sample"}'`
after the migration is applied and a build with the copy has run.

**The insert, exercised once with the gate forced on in a private copy of the step** (live gate untouched,
rows only in `lg1_out.record_place`, since dropped): 12,232 rows for 4,509 records, 4,729 (work, scheme)
pairs = the would-draw count; P1 all POINT, P2 all MULTILINESTRING, licence `lgcrrp-mis` on every row.
Inside the place listed: all but the 2 rows of **scheme 2821** (a 1,468 m city-corporation line whose
first, middle and last vertices are inside and 271 m of which runs outside the corporation's edge).
The card's check tests points, not the whole line; whether to test the whole line is open (below).

**Left for the read:** `lg1_out.lgcrrp_sample` in the `deshmap` database, 200 rows from the dry run
(191 lines, 9 markers, all tier A), plain table, no geometry. Everything else of `lg1_out` and all of
`lg1_src` were dropped.

## Tests

- `pnpm typecheck && pnpm lint && pnpm test` pass (see the PR).
- The 39 new `test_rules.sql` cases were run against the new rules in `pg_temp` on `deshmap` (all
  pass); the whole `test_rules.sql` needs a built database and was not run (it runs in the next build).
- Not run: `pnpm test:int` (no integration test touches this step), a build, the nightly checks.

## Open

- **Reconcile checks to add** (`etl/check/reconcile.ts` was being restructured by another builder):
  copy count "LGCRRP copy: rows of src.lgcrrp_scheme" against `public.lgcrrp_scheme` (no filter);
  no `lgcrrp_scheme` row while the gate is closed; drawn rows = the step's would-draw count
  (`bld.lgcrrp_judged` status `lgcrrp_scheme`, tier in the threshold) per record; every row P2 with a
  MultiLineString or P1 with a Point, licence `lgcrrp-mis`, `feature_id` `lgcrrp:<scheme_id>`; every
  tested point of a row inside the upazila it is listed under (not the whole line: see scheme 2821); no row in a work
  that had a P1/P2 from steps 30-37; one work_place row per work and scheme.
- **`etl/build/from.sh`** (PR #31, step dependencies) is not on main: when it lands, step
  37_lgcrrp reads `src.lgcrrp_scheme`, `pub_next.record`, `pub_next.place`, `bld.record_place`,
  `bld.place_up`, `bld.place_centre` (steps 20 and 30) and must run before 40.
- **The 46 Sadar works** (137 drawings): step 40 corrects "Sadar" readings after step 37. Either the
  correction moves to the record level (step 30 or 35), or this method reads the pourashava its own
  package number names. Owner's or a later card's call; strict until then.
- **Purchases** (20 works, street lights along named roads): refused as 37_rhd refuses them; a drawn
  line would make them sites (50_work). An owner's call.
- **Points or the whole line**: part 2 tests the first, middle and last vertex of each line, as the
  card says; one passing line (scheme 2821) leaves its city corporation by 271 m between them.
  Testing `st_coveredby(line, upazila)` instead would refuse it; not done without a ruling.
- **Tiers B, C, D**: 741 / 456 / 268 passing drawings not drawn by default; each needs its own read
  before a migration adds it to `threshold.tiers`.
- The `how` copy date is the constant `2026-12-25` written by the step (the warehouse's load date is
  not copied).
