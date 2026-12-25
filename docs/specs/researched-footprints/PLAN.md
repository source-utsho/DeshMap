# Researched footprints — plan

Plan of 25 Dec 2026, written from the code at `origin/main` 35432a5 (with the open PRs #43 AH2
`ah2-build-step` and #31 R2 `r2-refresh-from-step`, not merged). Stage 2 of `docs/FACTORY.md`
section 0, for [SPEC.md](SPEC.md). Line anchors are as of 35432a5; a builder re-finds them by name.
Card family **RF**, method **12**.

## 1. What exists and is reused

| What | Where | Reused for |
|---|---|---|
| Copy of a warehouse table into `src` | `etl/export/lgcrrp_scheme.sql`, `etl/load/lgcrrp_scheme.sql` (`src_next`, `-- @after-copy`), a line in `etl/lib/objects.tsv`, `export_object` in `etl/refresh.sh` 126 | the copy (RF1), same shape |
| A step that skips itself until its source is copied | `etl/build/37_lgcrrp.sql` (`to_regclass(...)`, `\if :have_…`), variables `b`, `pn`, `sx`, `gzs` for a private run | every RF step |
| A step that judges rows into `bld.*_judged`, writes `bld.record_place` only while its gate is on | `37_rhd.sql` 320-352, `37_lgcrrp.sql` | every RF drawing step |
| "Work already drawn" | `record_has_pin_or_line` (`37_rhd.sql` 113, `37_lgcrrp.sql` 366) | rule 5.1.5 |
| Place ancestry and centres | `bld.place_up` (`30_place.sql` 42), `bld.place_centre`, `etl.near_place_centre(pt, centres)` (`00_rules.sql` 3038) | inside tests, place-centre test |
| The typed-pin checks | `30_place.sql` 215-230, 815 (`shared_point`, `point_on_place_centre`), `coarse_point` (DATA "Location") | printed pins (RF3) |
| Lists that count for two-list pins | `etl.m3_point_list(source_id, ext_ids)` (`00_rules.sql` 2991); the gazetteer's `cluster_id` (same kind group, equal core, 150 m: LOCATE "The gazetteer") | two-list pins (RF4) |
| Lists that may carry a marker | `etl.about_list_ok(source_id, ext_ids, lists)` (`00_rules.sql` 3022) | the about ride (RF8) |
| Landmark rule | `etl.loc_landmark_only(kind, title)` in `loc_agent_rules.sql` 139 | RF4, RF8, called as is (**never edited**: hash invariants) |
| RHD road map, cut by km | `bld.rhd_seg` (`37_rhd.sql` 148: segments, chainage, `oline` direction), the piece rule (188-205), `etl.rhd_band_m` (`00_rules.sql` 3576), `etl.rhd_near` (3586) | RHD stretches (RF5) |
| LGED road map | `pub_next.road` (`road_code`, `geom`, `upazila_ids`, `scattered`, `n_parts`); the "pieces inside the upazila" rule of method 9 (`52_work_road.sql`, end) and of cited roads (`30_place.sql`, `scattered_road_part`) | LGED roads (RF6) |
| Gates and their guard | `app.loc_gate`, `app.loc_gate_eval`, trigger `app.loc_gate_guard` (migration 300); `etl/build/loc_gate_eval.sh` (judges `precision`, `n_min`, `wilson_lo`, `stratum_wrong_max`, `stratum_n_min`; strata keys must equal `lists` only when the threshold names `lists`) | six gates, no change to the script |
| The about-here marker | `pub_next.work_about`, `bld.about_would`, `etl.about_rows`, step `65_about_here.sql` (PR #43, open); the switch `DESHMAP_ABOUT_HERE` (`src/lib/switches.ts`, AH5, merged) | RF8 adds rows to the same table |
| A two-reader read tool | `scripts/loc-about-read.ts`, `src/lib/loc/about-read.ts` (`allocate`, `drawSample`, `readerId`, `readerItems`, `readerOrder`, `parseAnswers`, `scoreRead`, `gateArgs`), `scripts/loc-common.ts` | RF10, generalised, not copied |
| "How we know" | `src/lib/loc/how.ts`: `Basis` 16, `BASIS_BY_EVIDENCE` 23 (and the SQL `case` built from it, 64), `parseHow` 283, `howLine` 518 | RF11 |
| Pins with a dotted ring | `DOTTED_BASES` in `src/lib/map/data-layers.ts` 67 | RF11 adds `researched` |
| Story sheet "where" lines | `BASIS_KIND` in `src/components/story/story-facts.ts` 90, `whereBasis` | RF11 adds `area_researched` |
| Licences | `UNPUBLISHABLE_LICENCES` in `src/lib/loc/licence.ts` | RF11 adds `rf-doc` |
| Nightly checks | `etl/check/reconcile.ts` `locationEngine()` 1608 (already: rows of a closed gate's method, rows without licence or how, coordinates in how), `STEPS` 2420 | RF9 adds a part `researched()` |
| Build loop | `etl/build/build.sh` 53-57 (rules files, then `test_rules.sql`), 77 (every `NN_*.sql` in name order) | RF2 adds one rules glob |
| R2 step table | `origin/r2-refresh-from-step:etl/build/from.sh` (`STEP_TABLE`), `steps.ts`, `steps.test.ts` | section 6c |

**What is not reused, and why.** The warehouse table's computed facts (`near_*_m`,
`pt_in_work_upazila`, `shared_point_n`, `line_crosses_work_upazila`) are never the proof: DeshMap
recomputes each on its own outlines and lists, and uses the table's value only to refuse more (a
row the table calls shared is refused even if DeshMap's count says 1) and to cross-check (RF9).

## 2. Decisions

1. **Rows join by `record_id`, never by `work_id`.** The table's `work_id` is "a convenience, not the
   key of the fact" (contract column 3), and a build's work id is not stable (LG1). Each build maps
   `record_id` → `pub_next.record.work_id`. Other option: trust `work_id` (rejected: wrong after a
   relink). Measured 25 Dec: all 983 record ids resolve, each to the work the table names.
2. **Drawings are rows of `bld.record_place`** (P1, P2, or P3-P5 for places), like methods 6 and 11,
   so `work_place`, tiles, counts, badges and pages read them with no change. Other option: a table
   of its own like `work_about` (rejected: a P1/P2 drawing outside `work_place` is invisible to the
   45 files that read precision). Only the about ride (RF8) writes `work_about`, because a marker is
   not a precision.
3. **One step file per class, one rules file per class.** Steps `38_rf_0_rows.sql` (common),
   `38_rf_1_printed.sql`, `38_rf_2_lists.sql`, `38_rf_3_rhd.sql`, `38_rf_4_lged.sql`,
   `38_rf_5_place.sql`; later `66_rf_about.sql`. They sort after `37_rhd.sql` and before
   `38_site_confirm.sql` (so citizen confirmation applies to researched pins too). Rules in
   `etl/build/rf/<class>_rules.sql` with cases in `etl/build/rf/<class>_test.sql`, loaded by one glob
   that RF2 adds to `build.sh` after `loc_agent_rules.sql` and after `test_rules.sql`. Other option:
   one step and `00_rules.sql` (rejected: every class card would edit the same two files, so none could
   run beside another).
4. **The RHD cut is the RHD method's cut, not a new one, and `37_rhd.sql` is not touched.**
   `38_rf_3_rhd.sql` reads `bld.rhd_seg` as step 37 left it and runs the same piece and refusal SQL
   over the researched ranges. An integration test feeds the same range to both and requires the
   same geometry ("same cut as 37_rhd"), so the two cannot drift apart silently. Other option: move
   the cut into a shared function and call it from both (rejected for now: `rhd_stretch` is on, and
   a refactor of a live method belongs in its own card).
5. **Two lists = the gazetteer's cluster.** A researched point is a two-list pin when its gazetteer
   feature's cluster holds a feature of another list (`etl.m3_point_list` differs, both site, point,
   no flag, within 150 m). The pin is the pair's point, an OpenStreetMap node first, then NSDI, then
   DGHS, never a point the gazetteer worked out for an outline. Other option: the table's `near_*_m`
   with a name similarity of 0.75 (rejected: unmeasured; 27 rows have a same-kind point near but no
   equal core, and a primary school beside a high school is the usual case).
6. **A new basis `researched`.** Researched pins and lines carry it in the tiles (`bs`); its pins get
   the dotted ring; its lines are drawn at full width. Other option: reuse `typed` (rejected: the
   words say "coordinates in the record", which is false) or `matched` (rejected for printed pins).
7. **A new licence code `rf-doc`** (a public document, no licence stated: site only, never handed on)
   for printed pins and for researched places (a place row needs a licence for the nightly's "rows
   without licence or how"). Two-list pins take the licence of the pin's list; RHD `rhd-gis`; LGED
   `lged`.
8. **The copy leaves held rows out and keeps all others,** usable or not. The step applies the
   conditions of SPEC 5.1, so the nightly can count what each condition drops. Other option: copy only
   drawable rows (rejected: a row that stops drawing would vanish without a reason to count).
9. **No new switch.** A closed gate draws nothing, as for methods 6, 9, 10, 11. The words (RF11)
   merge before any gate is opened. The about ride also needs `DESHMAP_ABOUT_HERE`.
10. **Thresholds name batches and per-work caps; the eval script is unchanged.** Every RF threshold
    has `batches` (read by the step: only those batches draw), `per_work_max` (read by the sample
    tool), `n_min` 67, `wilson_lo` 0.92, `precision` 0.95, `stratum_wrong_max` 2, and **no
    `lists` key** (that key would make `loc_gate_eval.sh` require strata by list; RF strata are by
    batch). The lists a class may use are named `pin_lists` or `marker_lists`.
11. **The document kind is derived, never copied as text.** `etl.rf_tie_kind(source_host)` →
    `record_page` (e-GP), `lender_doc` (ADB, World Bank, AIIB, IsDB, JICA hosts), `gov_doc`
    (`gov.bd`), `notice_copy` (no host: a warehouse reference), `web_page` (any other). Five words,
    bn and en. (RF1 copies the host name only, not `source_url`: see section 3.)
12. **Method 12; migration 313 widens `method_no` to 12** with no gate row; each class's gate is its
    own migration (314-319).
13. **The read tool is one CLI over all classes,** `pnpm loc:rf sample|score --class <c>`, built on
    the functions of `about-read.ts` moved into a shared `src/lib/loc/read-core.ts` (AH4's tests stay
    green). Other option: six copies of the about tool (rejected: six places to fix the same bug).

## 3. Data

### The copy: `src.researched_footprint`

`etl/export/researched_footprint.sql`: one plain COPY of named columns, `where not held`, no join
(2,577 rows on 25 Dec 2026 13:44). Columns (the table's own names and order, as built by RF1):

`row_id, batch, work_id, record_id, record_tie_basis, tender_id, package_no, tender_ids_all,
package_nos_all, class, footprint_class, reader_kind, lon, lat, stated_as,
printed_decimals, list_name, list_id, km_from, km_to, source_type, source_host, quote_withheld,
reader_confidence, audit_quote, audit_ties, audit_position, audit_inside, audit_usable, held,
retender, coarse_kind, pt_upazila_id, pt_union_id, work_upazila_ids, pt_in_work_upazila,
near_nsdi_m, near_nsdi_id, near_dghs_m, near_dghs_id, near_osm_m, near_osm_id, near_overture_m,
near_overture_id, near_sitelist_m, near_sitelist_id, shared_point_n, near_admin_centre_m,
line_crosses_work_upazila, value_crore, best_precision_today, prepared_at, lon_num, lat_num,
in_latest_file, first_loaded_at, loaded_at, source_file_sha256, parser`

`source_host` is the lower-cased host name of `source_url` when it is a web address, else empty. RF1
found that 581 of 2,382 `source_url` values were a reader's words ("warehouse <table> <column> <id>
(…)" or a sentence), not addresses, and the warehouse's person screen does not read that column, so
the address itself is not copied (handoff 104).

Left out (comment in the export file, as LG1's): `tie_quote`, `label`, `audit_note`,
`quote_address`, `held_reason`, `licence_note`, `earlier_tender_or_package`, `pt_upazila_name`,
`pt_union_name`, `near_nsdi_name`, `near_dghs_name`, `near_osm_name`, `near_overture_name`,
`near_sitelist_name`, `near_admin_centre_what`, and `source_url` (above).

`etl/load/researched_footprint.sql`: `src_next.researched_footprint`, primary key `row_id`. As built
by RF1 (the orchestrator's change of 25 Dec: the table is reloaded several times a day by another
lane, and a refused file would stop the whole nightly copy): a row failing a per-row check is left
out, never the file (`batch ~ '^(pilot|t[1-9])$'`; `class` and `list_name` in their closed lists; a
point has both `lon_num` and `lat_num`; any position inside 20.5-26.7 N, 88.0-92.7 E; `km_from`/`km_to`
empty or a decimal number; code columns short codes; `source_host` a host name), counted in the
load log and the table's comment. The whole file is refused for a duplicate row id, a held row, a
header that is not the column list, or more than 20% of its rows left out. Index on `record_id`.
`objects.tsv`: `researched_footprint	public.researched_footprint (audited footprints of researched contracts; reloaded at reading checkpoints)	max(loaded_at)`.

### Build tables (`bld`, never served)

| Table | Made by | What |
|---|---|---|
| `bld.rf_row` | RF2 | one row per copied row: `row_id`, `record_id`, `work_id` (this build), `researcher` (`R<n>` from the row id), `set_i`, `class`, `status` (`ok`, or the first condition of SPEC 5.1 that fails: `not_usable`, `retender`, `not_latest`, `batch_not_read` is decided per class, `no_record`, `work_drawn`, `purchase`), `tie_kind`, `batch`, the facts it needs |
| `bld.rf_printed_judged`, `bld.rf_lists_judged`, `bld.rf_rhd_judged`, `bld.rf_lged_judged`, `bld.rf_place_judged` | RF3-RF7 | every row of the class with `status` = the class's evidence code (would draw) or the reason it does not, and the geometry it would draw |
| `bld.rf_about_would` | RF8 | the markers the rules allow, the same shape as `bld.about_would` |

### Rows written to `bld.record_place` (only while the class's gate is on, and only for rows whose batch the gate names)

| Class | precision | evidence | method | source | feature_id | licence | how |
|---|---|---|---|---|---|---|---|
| printed pin | 1 | `site_researched_printed` | `rf_printed_pin` | `researched` | `rf:<row_id>` | `rf-doc` | `{method, tie, batch, sites}` |
| two-list pin | 1 | `site_researched_lists` | `rf_two_list_pin` | `researched` | the pin's gazetteer id | the pin list's | `{method, tie, batch, feature:{name_en, name_bn, kind, source}, second:{source}}` |
| RHD stretch | 2 | `road_stretch_researched` | `rf_rhd_stretch` | `researched` | `rf:<row_id>` | `rhd-gis` | `{method, tie, batch, road_no, road_name, ranges:[{from_km, to_km}], band_m}` (km rounded to 3 decimals, so the nightly's coordinate pattern never trips) |
| LGED road | 2 | `road_researched` | `rf_lged_road` | `researched` | `rf:<row_id>` | `lged` | `{method, tie, batch, code, road_name}`; `road_code` set |
| researched place | 3, 4 or 5 | `area_researched` | `rf_place` | `researched` | `rf:<row_id>` | `rf-doc` | `{method, tie, batch}`; `place_id` the place; no geometry |

`how` never holds a coordinate, a web address or a row id. `stretch_m` for RHD rows as step 37's.

### Migrations (range 300-349; 312 is the last on `main`, 349 is L4's; no open PR adds one)

| No. | File | Card | What |
|---|---|---|---|
| 313 | `313_researched_method.sql` | RF2 | `loc_gate_method_no_check` → `method_no between 0 and 12`; no gate row |
| 314 | `314_rf_printed_pin_gate.sql` | RF3 | gate `rf_printed_pin`, closed |
| 315 | `315_rf_two_list_pin_gate.sql` | RF4 | gate `rf_two_list_pin`, closed, `pin_lists` `["osm","nsdi","dghs_loc"]` |
| 316 | `316_rf_rhd_stretch_gate.sql` | RF5 | gate `rf_rhd_stretch`, closed |
| 317 | `317_rf_lged_road_gate.sql` | RF6 | gate `rf_lged_road`, closed |
| 318 | `318_rf_place_gate.sql` | RF7 | gate `rf_place`, closed |
| 319 | `319_rf_about_gate.sql` | RF8 | gate `rf_about`, closed, `marker_lists` `["nsdi","osm","dghs_loc"]` |

Each threshold: `{"test":"rf_read","precision":0.95,"wilson_lo":0.92,"n_min":67,
"stratum_wrong_max":2,"per_work_max":3,"batches":["pilot","t1","t2","t3"],…}`. The numbers were
assumed free on 25 Dec 2026 at `origin/main` 35432a5 (`db/migrations/` ends 311, 312, 349; PRs #28,
#31, #43 carry none). A card re-checks before it commits; if another lane took a number, it takes the
next free one and says so.

**Read on live (orchestrator), never written by a card:** `app.loc_gate_eval` (the reads),
`app.loc_gate` (a gate opens through the guard).

## 4. Routes and screens

No new route, no new address, no new tile layer.

| Where | Change |
|---|---|
| `/api/tiles/works` | none in code: researched pins and lines are `work_place` rows; `bs` = `researched` through `BASIS_BY_EVIDENCE` |
| `/` map | `DOTTED_BASES` gains `researched` |
| `/w/[recordId]` | "How we know where" sentences (`howLine`); badges unchanged |
| story sheet | `whereBasis` line for a researched place |
| `/data`, place pages | none: researched rows count as their precision |
| the about ring | RF8 only: rows in `work_about`, drawn by the about-here layer |

## 5. The switch

None (decision 9). "Off = as before" is "every RF gate closed = as before", proved by RF9's nightly
counts (would-draw > 0, drawn 0) and by the unchanged e2e suite on a build with the gates closed
(A1).

## 6. Cards

Sizes are the house figure: **S about 0.3M tokens for the builder, M about 0.45M, L about 0.6M;
the review half again** (0.15M, 0.22M, 0.3M).

| # | Card | Makes true | Runs beside | Lock | Migration | Size | Builder + review |
|---|---|---|---|---|---|---|---|
| RF1 | The copy | (the table in `src`) | — | no | — | S | 0.3M + 0.15M |
| RF2 | Common rows, rules glob, method 12 | A1, A10, A11, rule 5.1 | RF11 | no | 313 | M | 0.45M + 0.22M |
| RF3 | Printed pins | A2, A9 (points) | RF4, RF10, RF11 | no | 314 | M | 0.45M + 0.22M |
| RF4 | Two-list pins | A4, A9 | RF3, RF10, RF11 | no | 315 | M | 0.45M + 0.22M |
| RF5 | RHD stretches | A5 | RF6, RF10 | no | 316 | L | 0.6M + 0.3M |
| RF6 | LGED roads | A6 | RF5, RF10 | no | 317 | M | 0.45M + 0.22M |
| RF7 | Researched places | A7, A13 | RF9 | no | 318 | M | 0.45M + 0.22M |
| RF8 | About-here ride | A8 | RF12 | no | 319 | M | 0.45M + 0.22M |
| RF9 | Nightly checks | A9, A10, A11, A12 (data side) | RF7 | no | — | M | 0.45M + 0.22M |
| RF10 | The read tool | (section 9 of the spec can run) | RF3-RF6 | no | — | L | 0.6M + 0.3M |
| RF11 | Words: how, basis, licence, story | A2-A8 words, A12, A14 | RF2, RF3, RF4 | no | — | M | 0.45M + 0.22M |
| RF12 | Docs | (section 15 of the spec) | RF8 | no | — | S | 0.3M + 0.15M |

**Order:** RF1 → RF2 (∥ RF11) → (RF3 ∥ RF4) → (RF5 ∥ RF6) → (RF7 ∥ RF9) → RF8 (after AH2 and AH7 are
merged) → RF12. RF10 runs beside RF3-RF6. At most two data cards at a time (FACTORY 5): the class
cards go in pairs. Cards side by side touch different files: each class card owns its step file,
its rules and test files under `etl/build/rf/`, its migration and its `*.int.test.ts`; RF10 and RF11
touch only TypeScript. The shapes they share (`bld.rf_row`, the `*_judged` columns, the `how` of
section 3) are fixed by RF2's handoff before the class cards start.

**No card needs the refresh lock.** Every build test runs on `deshmap_test` with mock `src`, `gz`,
`pub_next` and `bld` tables in a rolled-back transaction (the `loc.int.test.ts` and AH2
`about.int.test.ts` pattern). A dry run of a step against live `pub` uses a private schema read-only
(as LG1's `lg1_out`), only when no refresh or build is running (one heavy build at a time). The real
build is the orchestrator's (6b).

**Every card:**
- no edit to `etl.loc_prompt_version()`, `etl.loc_hash_basis`, `etl.loc_hash_candidates`, the hash
  functions of `etl/build/loc_agent_rules.sql`, `src/lib/loc/prompt.ts`, `src/lib/loc/item.ts`, or the
  item payload of `36_locate.sql` (calling `etl.loc_landmark_only` is fine);
- no edit to `37_rhd.sql`, `37_lgcrrp.sql`, `52_work_road.sql`, `65_about_here.sql`;
- with every RF gate closed, the build and the nightly are as before apart from the new checks, all
  0, and the would-draw counts printed;
- no coordinate, row id of the real table, title of a real work or real person's name in tests or
  docs: tests use made-up rows (`t1:999…:R1[0]`), made-up points;
- the private-name grep before pushing; push after every commit.

**RF1: the copy.**
- Goal: `src.researched_footprint` from the warehouse, every night, with the columns of section 3.
- Read: `etl/export/lgcrrp_scheme.sql`, `etl/load/lgcrrp_scheme.sql`, `etl/lib/objects.tsv`,
  `etl/refresh.sh` 100-140; docs/SOURCE.md "Traps"; DATA §2; the table's contract
  (`~/records/deshmap-full-map-20261225/factory/cards/S23.md`, Amendments 1 and 2).
- Touch: `etl/export/researched_footprint.sql`, `etl/load/researched_footprint.sql`,
  `etl/lib/objects.tsv`; DATA §2 (one bullet: what is copied, what is left out, held rows not
  copied), SOURCE (the table, its traps: `work_id` is not the key; `pt_in_work_upazila` empty = unknown;
  `lon`/`lat` text as the reader stored them).
- Tests first: the load's checks on a synthetic CSV in `deshmap_test` (`etl/refresh.test.sh` pattern):
  a bad batch, a point outside the box, a held row, a non-number km, all refused; a good file loads.
  The export names its columns one by one (the excluded-columns nightly check stays green).
- Out: any build step, gate or page. Never `select *`. One warehouse query, through the read-only
  command.
- Done: a dry export on the server writes about 2,000 rows; the load into a scratch `src_next` passes.

**RF2: common rows, the rules glob, method 12.**
- Goal: `38_rf_0_rows.sql` and `bld.rf_row` (SPEC 5.1 rules 1, 2, 4, 5, and the researcher and set
  facts of rule 7); the rules glob; `etl.rf_tie_kind(url)`; migration 313; the shared shapes.
- Read: `37_lgcrrp.sql` 1-70 and 360-380; `37_rhd.sql` 50-90; `build.sh` 50-80; migrations 300, 310;
  `docs/specs/about-here/PLAN.md` section 6 (the int-test pattern); this plan section 3.
- Touch: `etl/build/38_rf_0_rows.sql`; `etl/build/rf/common_rules.sql`, `etl/build/rf/common_test.sql`;
  `etl/build/build.sh` (two globs: `rf/*_rules.sql` after `loc_agent_rules.sql`, `rf/*_test.sql`
  after `test_rules.sql`); `db/migrations/313_researched_method.sql`;
  `src/lib/loc/rf.int.test.ts` (new; the mock tables RF3-RF8 extend).
- Tests first: `etl.rf_tie_kind` on each of the five kinds and on an empty value; `bld.rf_row` on mock
  rows: not usable, re-tender, not latest, record missing, record relinked to another work (the row
  follows the record), work drawn by another method (`record_has_pin_or_line`), purchase; the
  researcher and set parsed from `<batch>:<work>:R<n>[<i>]`; the step skips itself while
  `src.researched_footprint` is missing.
- Out: any drawing; any gate row.
- Hand-off: the column list of `bld.rf_row` and the `*_judged` contract (columns `row_id`,
  `record_id`, `work_id`, `status`, `geom`, `place_id`, `how`), copied into the cards' briefs.

**RF3: printed pins.**
- Goal: SPEC 5.2 "a printed pin", rules 5.1.6 and 5.1.7; gate `rf_printed_pin` (314).
- Read: `30_place.sql` 200-240 and 800-830 (the pin checks); DATA "Location" (`coarse_point`,
  `shared_point`); `etl.near_place_centre`; RF2's hand-off.
- Touch: `etl/build/38_rf_1_printed.sql`, `etl/build/rf/printed_rules.sql`,
  `etl/build/rf/printed_test.sql`, `db/migrations/314_rf_printed_pin_gate.sql`,
  `src/lib/loc/rf-printed.int.test.ts`.
- Rules: `stated_as = 'printed'`; `printed_decimals` 4 or more, or `dms`; point = (`lon_num`,
  `lat_num`) untouched; in the box; not within 30 m of a place centre; not within 50 m of an
  administrative centre (`near_admin_centre_m`); not shared (the same 5-decimal point for another
  work in the table, `shared_point_n` > 1, or in any other work's P1 row in `bld.record_place`);
  inside the work's place (union + 2 km, upazila, district; P6: the office's district, D10);
  researchers agree within 150 m; a set is all or none.
- Tests first (mock): each refusal; a 6-decimal point drawn; a 3-decimal point refused; a DMS point
  drawn; a set of 3 with one outside → none; two researchers 400 m apart → none; gate closed → no row;
  gate open, batch not named → no row.
- Out: two-list pins, the read.

**RF4: two-list pins.**
- Goal: SPEC 5.2 "a two-list pin"; gate `rf_two_list_pin` (315).
- Read: LOCATE "The two-list rule (card K2)", "The gazetteer" (clusters, 249-252);
  `etl.m3_point_list`; `36_locate.sql` near the `x` lateral join (the pair's point order).
- Touch: `etl/build/38_rf_2_lists.sql`, `etl/build/rf/lists_rules.sql`, `etl/build/rf/lists_test.sql`,
  `db/migrations/315_rf_two_list_pin_gate.sql`, `src/lib/loc/rf-lists.int.test.ts`.
- Rules: the cited object maps to a gazetteer id (`gz_feature` ids as given; OpenStreetMap
  `node N` → `osm:nN`, `way N` → `osm:wN`, `relation N` → `osm:rN`); it is site, point, no flag, its
  list one of `pin_lists`; its cluster holds a feature of another list (by `etl.m3_point_list`) within
  150 m, site, point, no flag; the pin is the pair's point (OSM node, else NSDI, else DGHS; never an
  outline's point); `etl.loc_landmark_only` false for the work's title; inside the work's place;
  researchers agree. Rows that fail only the second list keep status `one_list` (RF8 reads them).
- Tests first (mock): an NSDI + OSM-node pair drawn at the OSM point; an NSDI + OSM-way pair drawn
  at the NSDI point; an OSM point copied from NSDI counts as NSDI → `one_list`; an LGED-survey
  feature → refused; a `deshmap_pin` witness → `one_list`; a flagged witness → `one_list`.

**RF5: RHD stretches.**
- Goal: SPEC 5.3 "an RHD stretch"; gate `rf_rhd_stretch` (316).
- Read: LOCATE "Method 6", `37_rhd.sql` 148-300 (segments, ranges, pieces, judged refusals),
  `etl.rhd_band_m`, `etl.rhd_near`.
- Touch: `etl/build/38_rf_3_rhd.sql`, `etl/build/rf/rhd_rules.sql`, `etl/build/rf/rhd_test.sql`,
  `db/migrations/316_rf_rhd_stretch_gate.sql`, `src/lib/loc/rf-rhd.int.test.ts`.
- Rules: `list_name = 'rhd_road_line'`, the road number in `src.rhd_road_line`; `km_from` <
  `km_to` (equal: `rf_km_point`, a point, refused); one range per row; the band; at most 20 km with
  the band; the cut over `bld.rhd_seg` with 37's refusals (`chainage_beyond_line`, `rhd_km_gap`,
  `rhd_segment_short`, `rhd_segment_unclear`); within 2 km of the work's union or upazila (5 km of a
  district); one work, one RHD line per researcher (two researchers' lines that do not touch within
  500 m: none).
- Tests first: **"same cut as 37_rhd"**: the same road, km and mock segments through both steps give
  equal geometry; each refusal; km given backwards; a km with four decimals stored rounded in `how`.
- Out: RHD roads with no km (D4); any change to `37_rhd.sql`.

**RF6: LGED roads.**
- Goal: SPEC 5.3 "an LGED road"; gate `rf_lged_road` (317).
- Read: LOCATE "Method 1", "Method 9" (the pieces inside the upazila); `30_place.sql` around
  `scattered_road_part`; `52_work_road.sql` end (how method 9 draws); docs/handoff/83 section 1 (road
  keys: nine digits only).
- Touch: `etl/build/38_rf_4_lged.sql`, `etl/build/rf/lged_rules.sql`, `etl/build/rf/lged_test.sql`,
  `db/migrations/317_rf_lged_road_gate.sql`, `src/lib/loc/rf-lged.int.test.ts`.
- Rules: `list_name = 'pub_road'`, `list_id ~ '^[0-9]{9}$'`, in `pub_next.road` with `code_basis`
  `file`; the road touches the work's upazila within 2 km; the line is its pieces inside that upazila
  (P4 works) or the whole road when inside the work's district (P5 works); a road network or a road
  scattered over other upazilas only: refused; a work two researchers give different roads: both
  drawn only when each passes (a work on two roads is common), else none.
- Tests first: a nine-digit code drawn inside the upazila only; a five-character id refused; a
  derived (`lged2014:`) road never matched; a road 5 km outside refused.

**RF7: researched places.**
- Goal: SPEC 5.4; gate `rf_place` (318).
- Read: DATA §5 and "Location (`work_place`)"; `40_work_place.sql` (how the best row is chosen);
  `bld.place_up`.
- Touch: `etl/build/38_rf_5_place.sql`, `etl/build/rf/place_rules.sql`, `etl/build/rf/place_test.sql`,
  `db/migrations/318_rf_place_gate.sql`, `src/lib/loc/rf-place.int.test.ts`.
- Rules: `class = 'outline_by_id'` and `list_name = 'pub_place'` (the `other` rows are not taken);
  the place exists; its precision (union/ward 3, upazila/city corporation 4, district 5) is finer than
  the work's; it lies inside the work's place (ancestry in `bld.place_up`, or for P6 the office
  district); the finest place every other researched place of the work contains, else none; no
  researched or other pin or line on the work. Rows outside the work's place get status
  `rf_place_outside` (a lead for the area-fix lane, counted).
- Tests first: P5 work + union inside → P3 row; P4 work + upazila equal → nothing; a union of another
  district → `rf_place_outside`; two unions of one work → none; a work with a researched pin → none.
- A13: `/data` precision shares read `work_place` unchanged; the int test checks the work's best
  precision after step 40 on the mock.

**RF8: the about-here ride.**
- Goal: SPEC 5.2 "an about-here marker"; gate `rf_about` (319); markers in `pub_next.work_about`.
- Start only when AH2 (PR #43) and AH7 are merged.
- Read: `docs/specs/about-here/SPEC.md` sections 5 and 8; AH2's `etl.about_rows` and
  `65_about_here.sql`; AH7's work-page block.
- Touch: `etl/build/66_rf_about.sql`, `etl/build/rf/about_rules.sql`, `etl/build/rf/about_test.sql`,
  `db/migrations/319_rf_about_gate.sql`, `src/lib/loc/rf-about.int.test.ts`; the about block's
  sentence variant for `how.method = 'rf_about'` (`loc` words, bn/en); **only if the owner said yes to
  D1**, the CLAUDE.md sentence of SPEC section 15.
- Rules: RF4's `one_list` rows plus the rows with no second list near; the cited object a gazetteer
  **point** (OSM node, NSDI, DGHS; never an OSM way or relation), of an institution kind, list in
  `marker_lists` (`etl.about_list_ok`); AH's rules 3-10 repeated in `etl.rf_about_rows` (an int test
  "same rules as about_rows" holds them equal on shared mock cases); a work that has an AH marker gets
  no RF marker; parts numbered over the work's RF markers.
- Tests first: an NSDI school drawn as a marker; an OSM way refused; a bridge refused; a work with an
  AH marker for the same feature → one marker (AH's); for another feature → none (fail closed).

**RF9: nightly checks.**
- Goal: the data side of A9-A12, and the reload and conflict reports of SPEC 10 and 11.
- Read: `reconcile.ts` 1608-1700 and the AH3 part in the about-here plan section 7.
- Touch: `etl/check/reconcile.ts` (a part `researched()` called from `locationEngine()`); its tests
  on a mock `pub_next` in `deshmap_test` (`src/lib/loc/rf-checks.int.test.ts`; there is no
  `reconcile.test.ts`).
- Checks (label, fails when):

  | Label | Fails when |
  |---|---|
  | `researched rows of a batch their gate does not name` | an RF row whose `how.batch` is not in its gate's `batches` |
  | `researched rows whose finding may not draw now` | an RF row whose `feature_id` row is not usable, a re-tender, not latest, or missing from `src` |
  | `researched pins on shared points, place centres or administrative centres` | as SPEC 5.2 |
  | `researched pins from LGED's survey, another work's pin, or an outline's point` | as SPEC 5.2 |
  | `researched drawings outside the work's place` | outside union + 2 km / upazila / district |
  | `researched drawings on works another method drew` | an RF row and a non-RF P1/P2 row in one work in `pub_next` (the hourly update aside) |
  | `researched RHD stretches at a km point or over 20 km` | as SPEC 5.3 |
  | `researched places not finer, or not inside` | as SPEC 5.4 |
  | `researched facts holding coordinates, web addresses or row ids` | `how::text` matches the coordinate pattern, `https?://` or `:R[0-9]+\[` |
  | `researched footprints far from another method's drawing` | of the works where a researched drawing would draw but another method drew, the share more than 1 km apart is above 5% |

  Printed, not failing: would-draw and drawn per class and batch; refusals by status; drawings lost
  since the live `pub` by row id and reason; drawn rows of a gate's read whose drawing columns
  changed since the read; researched places outside the work's place (the area-fix leads); the
  table's own facts against DeshMap's (`shared_point_n`, `pt_in_work_upazila`,
  `line_crosses_work_upazila`), as a count of disagreements.
- Tests first: each check on a mock `pub_next` with one bad row and one good row.

**RF10: the read tool.**
- Goal: `pnpm loc:rf sample --class <c> --seed dm-rf-<c>-read-1` and `pnpm loc:rf score <dir>
  [--record]`, for the six classes, as SPEC section 9 pre-registers; `READ-SHEET.md` in this folder.
- Read: `scripts/loc-about-read.ts`, `src/lib/loc/about-read.ts` (and its tests),
  `scripts/loc-common.ts`, `etl/build/loc_gate_eval.sh`, docs/specs/about-here/READ-SHEET.md.
- Touch: `src/lib/loc/read-core.ts` (the generic parts moved out of `about-read.ts`, which then
  imports them), `src/lib/loc/rf-read.ts` (+ test), `scripts/loc-rf-read.ts`, `package.json`
  (`loc:rf`), `docs/specs/researched-footprints/READ-SHEET.md`.
- Behaviour: reads `bld.rf_<class>_judged` (would-draw rows) or `bld.rf_about_would`; strata by
  batch, proportional, cap 3 a work, census below 200, refuses to draw below 67 (`sizeProblem`
  with the class's `n_min`); per-class item lines (SPEC 9 table), from DeshMap's own tables, with no
  coordinate, metre, id or row text; for printed pins the named places within 1 km by name only; a
  second seed only after the first one's recorded failure; answers fixed by sha256 at the first
  score; the bar judged by `loc_gate_eval.sh` alone (`LOC_GATE_ROLLBACK=1` without `--record`), test
  set `rf_read`, detail `{seed, sample, strata:{<batch>:{n,wrong}}, silent_share}` (the last for
  places).
- Tests first: allocation with a cap; census below 200; refusal below 67; a researched-place answer
  "say nothing" counts right; a sheet line holding a digit pattern of a coordinate refused
  (`NotShowable`); AH4's tests unchanged and green.

**RF11: words.**
- Goal: every sentence of section 7b; the basis; the licence; the story line.
- Read: `src/lib/loc/how.ts` 1-70, 141-260, 518-620; `how.test.ts`; `licence.ts`;
  `src/lib/i18n/messages/{bn,en}/loc.ts`; `story-facts.ts` 80-160; `data-layers.ts` 60-90; DESIGN
  "Words".
- Touch: `how.ts` (`Basis` gains `researched`; `BASIS_BY_EVIDENCE` the four pin/line evidence codes;
  `ResearchedHow` types; `parseHow`; `howLine` branches), `how.test.ts`; `licence.ts` (`rf-doc`),
  `licence.test.ts`; `data-layers.ts` (`DOTTED_BASES`) and its test; `story-facts.ts`
  (`BASIS_KIND.area_researched`) and its test; `loc.ts` and `story.ts` messages, bn and en.
- Tests first: one `howLine` case per class and tie kind, in both languages; no output holds a digit
  run like a coordinate, a URL or a row id; `basisOf(1, 'site_researched_printed')` = `researched`;
  `geometryPublishable('rf-doc')` false; the dotted-ring expression includes `researched`.
- Out: any SQL. Merges before the first gate migration is applied.

**RF12: docs.**
- Goal: SPEC section 15's doc sections, and the specs index row's state.
- Touch: LOCATE (methods table row 12, "Method 12 — researched footprints", gates table rows, evidence
  codes, licences, "What is stored and shown"), DATA (§2, location table rows, checks), SOURCE (if
  RF1 left anything), ARCHITECTURE (migrations 313-319), DESIGN "Words", `docs/specs/README.md`.
- Out: code.

## 6b. Order of operations on live (the orchestrator only)

1. Merge RF1. The next refresh (by hand, never waiting for a timer) copies the table. Check the row
   count against the warehouse's (not held).
2. Merge RF2 and RF11; deploy in an idle window; `pnpm db:migrate` applies 313. Refresh: `bld.rf_row`
   is filled, nothing drawn. The nightly passes.
3. Merge each class card as it passes (pairs), deploy, `pnpm db:migrate` (its gate, closed), refresh.
   Each class's would-draw count is printed by its step and by RF9.
4. **A read only when its class has 67 or more would-draw items** (cap 3 a work). Today that is likely
   only `rf_lged_road`. Sample, two fresh reader sessions, score, `--record`. The gate opens only on
   the bar. On a fail: read every wrong item; a rule found is a card; the second seed only on fresh
   rows.
5. The refresh that draws (from step 37 with R2, else full). The nightly passes. Swap.
6. **Walk** at 360×740, bn and en, light and dark, against the checks of the open class (A1 always).
   Screenshots in the step's record folder.
7. **Owner told** what opened, the numbers, and the rollback: close the gate (an `update … set
   enabled = false`, which the guard allows) and refresh.
8. When the sources lane loads a new batch: the would-draw counts show it, nothing of it draws; a
   top-up read of the class including that batch, then a migration naming it.

## 6c. R2's step table (if `r2-refresh-from-step` is merged first)

New `steps` line entries, in order: `… 37_rhd 38_rf_0_rows 38_rf_1_printed 38_rf_2_lists 38_rf_3_rhd
38_rf_4_lged 38_rf_5_place 38_site_confirm … 65_about_here 66_rf_about …` (65 arrives with AH2).
Expected lines (the test `steps.test.ts` is the judge; regenerate with `pnpm exec tsx
etl/build/steps.ts` and paste):

```
38_rf_0_rows needs bld.record_place pub_next.record
38_rf_0_rows outside src
38_rf_1_printed needs bld.place_centre bld.place_up bld.record_place bld.rf_row pub_next.place
38_rf_1_printed changes bld.record_place
38_rf_1_printed outside gate:rf_printed_pin
38_rf_2_lists needs bld.place_up bld.record_place bld.rf_row pub_next.place pub_next.record
38_rf_2_lists changes bld.record_place
38_rf_2_lists outside gate:rf_two_list_pin gz
38_rf_3_rhd needs bld.place_up bld.record_place bld.rf_row bld.rhd_seg pub_next.place
38_rf_3_rhd changes bld.record_place
38_rf_3_rhd outside gate:rf_rhd_stretch src
38_rf_4_lged needs bld.place_up bld.record_place bld.rf_row pub_next.place pub_next.road
38_rf_4_lged changes bld.record_place
38_rf_4_lged outside gate:rf_lged_road
38_rf_5_place needs bld.place_up bld.record_place bld.rf_row pub_next.place
38_rf_5_place changes bld.record_place
38_rf_5_place outside gate:rf_place
66_rf_about needs bld.place_centre bld.rf_row pub_next.place pub_next.record pub_next.work pub_next.work_about pub_next.work_place
66_rf_about changes pub_next.work_about
66_rf_about outside gate:rf_about gz
```

`from 37` re-runs every RF step after the 37 steps (they need `bld.rhd_seg` and step 37's
`record_place`); no new `start` line is needed. If R2 merges after the RF cards, R2's builder
regenerates the table. If two RF cards merge in one day with R2 live, the second rebases and
regenerates (a one-line conflict).

## 7. Tests: which test proves which check

| Check | Test |
|---|---|
| A1 | `rf.int.test.ts` "gates closed: no RF row in record_place" (RF2) and each class's "gate closed" case; RF9 nightly "rows of a method whose gate is closed" (existing, 1622) at 0; the e2e suite unchanged on that build |
| A2 | `rf-printed.int.test.ts` (RF3); `how.test.ts` printed cases (RF11); `data-layers.test.ts` dotted ring for `researched`; walk screenshot |
| A3 | `how.test.ts` printed + tie kinds, both languages; walk |
| A4 | `rf-lists.int.test.ts` (RF4); `how.test.ts` two-list case |
| A5 | `rf-rhd.int.test.ts` "same cut as 37_rhd" and refusals (RF5); `how.test.ts` RHD case |
| A6 | `rf-lged.int.test.ts` (RF6); `how.test.ts` LGED case |
| A7 | `rf-place.int.test.ts` (RF7); `story-facts.test.ts` researched place line |
| A8 | `rf-about.int.test.ts` (RF8); AH's `e2e/about-*.spec.ts` on a fixture with one RF marker |
| A9 | the class int tests' refusal cases; RF9 checks "shared points …", "LGED's survey …", "outside the work's place", "km point" |
| A10 | `rf.int.test.ts` "work drawn by another method"; RF9 "drawings on works another method drew" |
| A11 | `rf.int.test.ts` "row turns not latest / held / not usable / re-tender → no row next build"; RF9 "finding may not draw now", "drawings lost" report |
| A12 | `how.test.ts` "no coordinate, URL or row id in any line"; RF9 "facts holding coordinates, web addresses or row ids"; the copy leaves the free-text columns out (RF1 export test) |
| A13 | `rf-place.int.test.ts` best precision after step 40; /data unchanged code |
| A14 | the existing pin aria test, with a `researched` pin in the fixture (RF11) |

## 7b. Words (bn / en), all new keys

`loc` (RF11; RF8 adds the about variant):

| Key | bn | en |
|---|---|---|
| `basis.researched` | সঠিক স্থান — এই চুক্তির একটি নথি থেকে, যন্ত্রে দুবার পড়ে যাচাই করা | Exact place — from a document of this contract, checked by two machine readings |
| `basis.researchedLine` | এই রাস্তায় — এই চুক্তির একটি নথি থেকে | On this road — from a document of this contract |
| `how.rf.tie.record_page` | ই-জিপিতে দরপত্রটির নিজের পাতা | The tender's own page on e-GP |
| `how.rf.tie.lender_doc` | প্রকল্পের ঋণদাতার প্রকাশ করা একটি নথি | A document the project's lender published |
| `how.rf.tie.gov_doc` | একটি সরকারি নথি | A government document |
| `how.rf.tie.notice_copy` | একটি সরকারি বিজ্ঞপ্তি | An official notice |
| `how.rf.tie.web_page` | একটি উন্মুক্ত ওয়েব পাতা | A public web page |
| `how.rf.printed` | {tie}-এ এই চুক্তির কাজের জায়গার স্থানাঙ্ক (অক্ষাংশ ও দ্রাঘিমাংশ) ছাপা আছে; দেশম্যাপ সেখানে পিন বসিয়েছে। | {tie} prints the coordinates (latitude and longitude) of this contract's site; DeshMap put the pin there. |
| `how.rf.printedMany` | {tie}-এ এই চুক্তির {n}টি জায়গার স্থানাঙ্ক ছাপা আছে; প্রতিটিতে একটি পিন। | {tie} prints the coordinates of {n} sites of this contract; there is a pin at each. |
| `how.rf.lists` | {tie} এই চুক্তিকে {name}-এর সঙ্গে যুক্ত করে। দুটি আলাদা তালিকা, {a} ও {b}, প্রতিষ্ঠানটিকে ১৫০ মিটারের মধ্যে দেখায়; পিনটি {a}-এর বিন্দুতে। | {tie} ties this contract to {name}. Two separate lists, {a} and {b}, put the institution within 150 m of each other; the pin is at {a}'s point. |
| `how.rf.rhd` | {tie}-এ এই চুক্তির জন্য সওজের সড়ক {road} ও কিলোমিটার {km} দেওয়া আছে; রেখাটি সওজের নিজের সড়ক মানচিত্রে সড়কের সেই অংশ, দুই প্রান্তে {band} মিটার করে বাড়ানো, কারণ কিলোমিটারের হিসাব হুবহু নয়। | {tie} gives RHD road {road} and km {km} for this contract; the line is that part of the road on RHD's own road map, {band} m longer at each end because a km figure is not exact. |
| `how.rf.lged` | {tie}-এ এই চুক্তির জন্য এলজিইডির সড়ক {code} ({road}) লেখা আছে; রেখাটি এলজিইডির সড়ক মানচিত্রে {place}-এর ভেতরে সেই সড়ক। | {tie} names LGED road {code} ({road}) for this contract; the line is that road in LGED's road map, inside {place}. |
| `how.rf.checked` | একটি যন্ত্র-পাঠ তা খুঁজে পেয়েছে; আলাদা আরেকটি পাঠ তা মিলিয়ে দেখেছে। কেউ মাঠে গিয়ে দেখেনি। | One machine reading found it; a second, separate reading checked it. Nobody has checked it on the ground. |
| `about.rf` (RF8, in the about block) | {tie} কাজটিকে {name}-এর সঙ্গে যুক্ত করে। প্রতিষ্ঠানটির জায়গা শুধু {list_long}-এ আছে, তাই চিহ্নটি "প্রায় এখানে", পিন নয়। | {tie} ties the work to {name}. Only {list_long} gives the institution's position, so the mark says "about here", not a pin. |

`story` (RF11):

| Key | bn | en |
|---|---|---|
| `where.basis.researched` | এই চুক্তির একটি নথিতে কাজের জায়গা হিসেবে {placeOf} নাম আছে; দুটি আলাদা যন্ত্র-পাঠে তা খুঁজে ও মিলিয়ে দেখা হয়েছে। | A document of this contract names {placeOf} as where the work is; two separate machine readings found and checked it. |

The {tie} word is the tie kind's, lower-cased in English mid-sentence by the formatter, as other
how lines do. Lists' names: the about-here step's `loc.about.list.short.*` and `loc.about.list.long.*`
(`aboutListKeys` in `src/lib/loc/about.ts`); credits as `loc.about.credit.*`.

## 8. Risks

- **The pools are small.** On today's table only the LGED-road class reaches 67 would-draw items.
  The others wait for tier 3 and later tiers. If the sources lane stops, most gates never open. The
  plan builds them anyway because the build is cheap next to the reads, and the would-draw counts
  tell the owner when a read is possible.
- **Reads have failed before on "typed" sources.** LGED's urban schemes failed four reads on
  locality names near the drawing (handoff 81). A printed site set may fail the same way where the
  document's list is longer than the contract. The per-work cap and the batch strata make such a
  failure visible; the fix is a rule, never a re-score.
- **The tie rests on the audit.** No read re-checks the document. If the audit was weak for a batch
  (128 weak ties in tier 1's first pass), its rows were marked not usable, but a systematic slip would
  pass the read when the texts are silent. The researched-place read records its "say nothing" share
  for this reason.
- **AH2 may change** before RF8 starts: RF8 repeats its rules by test, so a change there fails RF8's
  "same rules" test and is seen.
- **The hourly update** can give a researched-drawn work a typed pin between builds; for a day the
  work has both. The nightly removes the researched one at the next build. Accepted, as for the other
  methods.
- **Free text could enter through a new column.** The export names its columns; a new warehouse
  column is never copied without a card.
- **What would make the plan wrong:** the table's `record_id` stopping to be a DeshMap record id (the
  contract says it is); the sources lane changing a class's meaning; AH not shipping (RF8 then waits);
  the owner saying no to D1 (RF8 is dropped; the rest stands).

## 9. Found while planning

1. **The hand-over's per-class usable counts include held rows.** It says usable rows by class:
   point 739, line by id 429. Those are `audit_usable` rows, held or not. Usable **and not held**:
   point 715, line by id 425 (outline 111, other 8, stretch described 5 agree). Its work count, 731,
   is right. A further 23 usable point rows are re-tender rows (printed sites of one cancelled tender
   of a package): drawable point rows are 692.
2. **`pt_in_work_upazila` is a boolean** in the table, with empty for "unknown" (the contract says
   `true | false | unknown`). 1,742 of 2,017 rows are unknown, because most of these large works
   have no upazila in DeshMap (P5 and P6). DeshMap's own inside test is the rule anyway.
3. **`printed_decimals` is empty on 80 usable printed rows** (9 works, 6,124 crore). Without it no
   pin can be proved (decision D9), and DeshMap cannot recompute it because the quote is not copied.
4. **Three `pub_road` rows carry an RHD-style id** (`Z` and four digits), not an LGED code; they are
   never in DeshMap's road map and give nothing. Worth a note to the sources lane.
5. **Eight `other` rows carry a DeshMap place id** (3 works). The class says `other`, so the place
   class does not take them. If they are really outlines, the sources lane can reclassify them.
6. **The table's `near_*` facts are "nearest of the same coarse kind", not "same name".** 35 rows have
   a point of another list DeshMap holds within 150 m, but only 8 of them are the same institution by
   the gazetteer's own rule (equal core name). Using the table's metres alone would have drawn 27 pins
   on a neighbouring institution.
7. **Most tie addresses are e-GP pages** (718 of 1,241 drawable rows), the rest lenders' (226),
   warehouse copies (111), government sites (82) and others. Readers may not open e-GP (helpers never
   request it), which is one reason the reads judge from DeshMap's own facts only.
8. **OpenStreetMap ways cited as points** (231 drawable rows): a point a reader stored for a way is
   the way's worked-out centre. The about-here step already refuses an outline's point (AH2, section
   5), and so does this plan; 136 of the 231 are also shared points.
9. **RHD km given as one number** (15 rows, all one work): a point at a km mark, which the chainage
   rule never draws.
10. **No contract fact makes a rule impossible or unsafe**, provided the four columns above are read
    as described. The one unsafe use would be taking `near_*_m`, `shared_point_n` or
    `pt_in_work_upazila` as proof; the plan never does.

## 10. Measured

Tokens per card, filled in as cards finish.

| Card | Builder | Review | Fix round | Notes |
|---|---|---|---|---|
| RF1 | | | | |
| RF2 | | | | |
| RF3 | | | | |
| RF4 | | | | |
| RF5 | | | | |
| RF6 | | | | |
| RF7 | | | | |
| RF8 | | | | |
| RF9 | | | | |
| RF10 | | | | |
| RF11 | | | | |
| RF12 | | | | |

## 11. Cost

| | Tokens |
|---|---|
| Builders: 2 S, 8 M, 2 L | 0.6M + 3.6M + 1.2M = **5.4M** |
| Reviews (half again) | **2.7M** |
| Cards | **8.1M** |
| All in, with the house factor of 1.75 for fix rounds, sweeps and walk fixes | **about 14M (range 11M-19M)** |
| Each read, when its pool allows (two reader sessions and the scoring) | about 0.5M-1M; six reads about 3M-6M, most of them weeks away |

Without RF8 (if D1 is no): 7.4M for the cards, about 13M all in.
