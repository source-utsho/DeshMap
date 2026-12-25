# About here — plan

Plan of 25 Dec 2026, written from the code at `origin/main` 9b53c63 (and the R2 branch
`origin/r2-refresh-from-step` 860ef65, not merged). Stage 2 of `docs/FACTORY.md` section 0, for
[SPEC.md](SPEC.md). Line anchors are as of 9b53c63. A builder re-finds them by the function name.

## 1. What exists and is reused

| What | Where | Reused for |
|---|---|---|
| Reader decisions on current hashes | `etl.loc_decisions(regclass)`, `etl.loc_site_placements(regclass)` in `etl/build/loc_agent_rules.sql`; TS twin `src/lib/loc/decide.ts` | which items are accepted, the parts of a work. Called, **never edited** (hash invariants) |
| Step 37's eligibility filter | `etl/build/37_loc_agent.sql` lines 43-104 (the `ok` CTE: `site_ok`, point, no flag, no `lged_edu`, no LGED-tagged OSM, `etl.loc_landmark_only`, no P1/P2, inside the best place, `shared` features, multi-site whole) | the same conditions, re-applied after step 60 on work ids (section 2, decision 3). Step 37 itself is not changed |
| Landmark rule | `etl.loc_landmark_only(kind, title)` in `loc_agent_rules.sql` | rule 5, called as is |
| Place-centre test | `point_on_place_centre` in `etl/build/30_place.sql`; check "pins within 30 m of a place centre" (`reconcile.ts` 869) | rule 4, as a SQL predicate on `pub_next.place` centres |
| Gates and their guard | `app.loc_gate`, `app.loc_gate_eval`, trigger `app.loc_gate_guard` (migration 300); `etl/build/loc_gate_eval.sh` | the new gate row; recording the read |
| Gate with a hand-read bar | migration 311 (`{"test":"hand_read_200","precision":0.95,"n_min":200,"wilson_lo":0.92}`) | the same bar, plus `stratum_wrong_max` |
| Works tile | `worksTile` in `src/lib/map/server/tiles.ts` 132-150, `workConditions` 115-130 | a third layer, `about`, under the same filters, cache and rate limit |
| Tile property names | `src/lib/map/tile-schema.ts` (`SOURCE_LAYER`, `WORK_PROPS`) | `about` layer, `ls` (list) property |
| Map layers | `src/lib/map/data-layers.ts`: `SOURCES` 64, `LAYERS` 90, `addDataLayers` 442, pins 583-605, the true-size accuracy halo 608-620 (`METRES_PER_PIXEL_Z0 * 0.916`), tap query 355-380 | the marker layer, the 1 km disc (same metres-to-pixels expression), taps |
| Map images | `src/lib/map/images.ts` (`MapImage`, `imageId`, `paintImage`, the dotted ring 106) | a `ring` image per theme and stage |
| Legend | `src/components/map/MapLegend.tsx` 74-92 (the union-tier key) | one row |
| Work page location | `src/app/w/[recordId]/page.tsx` 121-135 (hint rows, `markAt`), 277-304 (`MiniMap`, `PlaceHint`, `HowWeKnow`) | the about block in place of `PlaceHint`; the mark on the mini-map |
| Mini-map mark | `src/components/work/MiniMap.tsx` (`mark`, `markCredit`, 176-186, 241), `markAt` in `minimap.ts` 192 | a second mark kind, `ring`, plus a disc of projected radius |
| "How we know" | `src/lib/loc/how.ts` (`howLine` 518; the `agent_site` line 607-613); `src/components/work/HowWeKnow.tsx` | one sentence for the marker |
| Badges | `src/lib/i18n/glossary.ts` 183-209 (`PRECISION_BADGES`, `precisionBadge`, `precisionShape`) | unchanged; the second line is new words |
| Place hint | `etl/build/51_place_hint.sql`, `src/lib/loc/hint.ts`, `src/components/work/PlaceHint.tsx`, `src/lib/data/place-hints.ts` | left as is; hidden on a work with a marker |
| Credits | `loc.hint.osm` / `nsdi` / `dghs_loc` in `src/lib/i18n/messages/{bn,en}/loc.ts` 163-170 | the same credits with ◯ |
| Licences | `src/lib/loc/licence.ts` (`UNPUBLISHABLE_LICENCES`) | unchanged: all three lists are already site-only |
| /data numbers | `src/app/data/_lib/stats.ts` `precisionShares`, `src/app/data/page.tsx` 124, `src/app/data/content.ts` 282, 294 | the second number and wording |
| Place precision | `src/components/place/PlacePrecision.tsx`, `getPlacePrecision` in `src/lib/data/profiles.ts` | the second number for a place |
| Switches | `src/lib/switches.ts` (`netPagesFeed`, `netSignup`), `e2e/net1-off.spec.ts` | `aboutHere()` and `e2e/about-off.spec.ts` |
| e2e fixture guard | `src/lib/auth/send/file.ts` 16 (never in production unless `DESHMAP_E2E=1`) | the same guard for the e2e marker fixture |
| Nightly checks | `etl/check/reconcile.ts` `locationEngine()` 1608, `STEPS` 2420 | a new part `aboutHere()` of step `locationEngine` |
| Build loop | `etl/build/build.sh` 77 (every `NN_*.sql` in order) | the new step runs by its number |
| R2 step table | `origin/r2-refresh-from-step:etl/build/from.sh` 33 (`steps …` line), 52-91; `steps.ts`, `steps.test.ts` | if R2 is merged first, the new step's lines are pasted (card AH2) |

**Every reader of precision stays as it is.** The count behind the spec's argument, from
`grep -E "precision\s*(<=|<|=|between|in|>=|>)\s*[0-9(]|precision = any|\.precision ===?"` outside tests:
about 200 places in about 45 files. The largest are:

| File | Places |
|---|---|
| `etl/check/reconcile.ts` | 35 |
| `etl/build/36_locate.sql` | 15 |
| `src/lib/loc/how.ts` | 14 |
| `etl/build/40_work_place.sql` | 12 |
| `scripts/loc-pilot.ts` | 11 |
| `etl/build/35_sharpen.sql` | 10 |
| `src/lib/data/works.ts` | 9 |
| `etl/build/52_work_road.sql`, `30_place.sql` | 7 each |
| `src/components/work/minimap.ts` | 5 |

Also every reader of `best_precision` (`src/lib/map/server/data.ts` 196, `src/lib/data/capture.ts`
129 and 255, `src/app/data/_lib/stats.ts`, `src/lib/data/card.ts`, `src/lib/contrib/places.ts`).
None of them is touched.

## 2. Decisions

1. **A marker is a row of a new table `pub.work_about`, not a precision level and not a row of
   `work_place`.**
   - Weighed: a `kind` column on `work_place` with a P3/P4 row carrying a point.
   - Why not: it breaks the nightly check "geometry only on P1 / P2 rows (and on all of them)" (393),
     which must then learn an exception. It feeds `40_work_place.sql`'s same-key and ancestor
     de-duplication (19-24, 61-66), which keys P3+ rows on `place_id` and would merge or drop marker
     rows. And it reaches `capture.ts` 75, `camera.ts` 37, `works.ts` 851 and `tenders.sql` 98-131,
     which copy or test `geom`.
   - A separate table is read only by the code this step writes.
2. **The marker step is new, `etl/build/65_about_here.sql`, after `60_firm_office.sql` and before
   `70_stats.sql`.**
   - Why there: rule 8 (not drawn exactly) needs every method's P1/P2, including step 52's
     `road_named` lines, which come after step 37. Rule 9 (not a purchase) needs `work.site_kind`
     from step 50 and step 60's changes. Work ids exist only from step 50.
   - Weighed: adding marker rows inside step 37. It runs on records before any of these exist.
3. **Eligibility is written once, as `etl.about_rows(p_candidates regclass)` in `etl/build/00_rules.sql`.**
   - It is not in `loc_agent_rules.sql`: that file holds the hash functions, and the hash invariant
     forbids edits beside them. It is not a refactor of step 37 either: 37 stays byte-identical, so
     the exact-pin path cannot change by accident.
   - That makes the conditions exist twice, in 37's `ok` CTE and here. An integration test holds
     them together: on mock tables, with both gates forced open in a rolled-back transaction, every
     `agent_site` P1 row of step 37 is a row of `etl.about_rows` for the same record and feature
     (`about.int.test.ts`, "same rule as step 37").
   - The two differences are written in the function's header: the list rule (`deshmap_pin` and
     `lged_edu` out, DGHS per decision D1) and the place-centre test. Step 37 has neither, because
     `agent_site` is closed and its own checks run on `work_place`.
4. **Would-draw rows are always made; marker rows only while the gate is open.**
   - Step 65 writes `bld.about_would` every build, whatever the gate. The read samples it, and the
     nightly prints its count.
   - It writes `pub_next.work_about` from it only while `agent_site_about` is enabled. The table is
     always created, empty when closed, so `pub` always has it and readers need no guard after the
     first build with step 65.
   - `bld` is DeshMap's working schema, never served.
5. **The tile reads the stage and "drawn exactly" live, not a copy.** The hourly update
   (`etl/build/tenders.sql` 98-131, 150-196) rewrites `pub.work_place` rows, their `stage` and
   `sort_date`, and can give a new record a pin between builds. So the `about` layer joins
   `pub.work_place wp` on `(work_id, seq = 1)` for `workConditions`. It drops a marker whose work has
   any `wp.precision <= 2` row (`not exists`, indexed on `work_id`). Weighed: copying stage into
   `work_about`, which goes stale within the hour (A8).
6. **The marker is a symbol layer drawn from an image, `dm-ring:<theme>:<stage>`** (`images.ts`), not
   a `circle` layer. A circle layer cannot draw a dashed stroke, and the dash is what tells it from a
   pin.
   - The disc is a `circle` layer on the selected marker only (filter on `rid`), with the halo's
     metres-to-pixels expression at a radius of 1,000 m.
   - `icon-overlap: 'never'` among markers; layer order below chips and pins.
   - Checked against current MapLibre GL JS 6 docs before AH6 relies on `icon-overlap` and
     `circle-radius` expressions (Context7, as `CLAUDE.md` asks).
7. **One switch, `DESHMAP_ABOUT_HERE`** (`aboutHere()` in `src/lib/switches.ts`).
   - While off, the tile route omits the `about` layer, the work page and story sheet render no about
     line or block, the legend has no row and /data and the place page have no line.
   - Weighed: the gate alone. With the gate open and the walk not done, the markers would be live
     before anyone looked at them (`docs/FACTORY.md`: a step of several cards ships behind a switch).
8. **The read has its own small tool, `scripts/loc-about-read.ts` (`pnpm loc:about`)**, not the
   reader sheet.
   - The questions differ (identity and "nothing contradicts").
   - The sheet `dm-loc-3` (`src/lib/loc/prompt.ts`) must not change while answers are in play.
   - The item text reuses `renderItem`'s masking (`src/lib/loc/item.ts`) by import, unchanged.
9. **e2e with markers uses a fixture, not live rows.** `deshmap` has no marker rows until the gate
   opens, and tests may not write `pub`.
   - While `DESHMAP_E2E=1` and outside production, as `src/lib/auth/send/file.ts` guards, the about
     reader (`src/lib/data/about.ts`) and the tile take extra rows from `E2E_ABOUT_FIXTURE` (a JSON
     file the e2e setup writes).
   - The setup picks three real P3 works read-only from `pub` and places made-up points inside their
     unions; one of them is a two-part work.
   - The tile passes fixture rows as `unnest` arrays, as `placesTile` passes its values (tiles.ts
     86-105).
   - `about-fixture.test.ts` proves the branch is dead in a production build without
     `DESHMAP_E2E=1`.

## 3. Data

**Migration `db/migrations/312_agent_site_about_gate.sql`** (the location range 300-349; 311 is the
last applied, 349 is L4's):

```sql
insert into app.loc_gate (method, method_no, threshold, changed_by, note) values
  ('agent_site_about', 7,
   '{"test":"hand_read_200","precision":0.95,"n_min":200,"wilson_lo":0.92,"stratum_wrong_max":2,
     "lists":["nsdi","osm","dghs_loc"]}',
   'migration 312',
   'about here: two readers agreed on the institution, one list places it; a marker, never a pin (owner 25 Dec 2026)');
```

`method_no` 7 is inside the check (0-11 since migration 310). `lists` is the threshold's statement of
which lists may draw. `etl.about_list_ok` reads it, so D1 (DGHS out) is one update by a later
migration, not a code change.

**`pub_next.work_about`** (made by step 65; swapped with `pub`):

| Column | Type | What |
|---|---|---|
| `work_id` | text not null | `pub.work.work_id` |
| `part` | smallint not null | 0, or 1..n_parts |
| `n_parts` | smallint not null | |
| `record_id` | text not null | the record whose decision gave it (the lowest record id when several agree) |
| `feature_id` | text not null | `<source>:<id>`, never shown |
| `list` | text not null | `nsdi` / `osm` / `dghs_loc` |
| `licence` | text not null | `gz.source.licence` |
| `geom` | geometry(Point, 4326) not null | the list's own point, `gz.feature.pt`, untouched |
| `place_id`, `union_id`, `upazila_id`, `district_id` | text | the work's best place (P3/P4) it lies in, for counts |
| `how` | jsonb not null | `{method:'agent_site_about', part, parts, readers, prompt_version, feature:{name_en, name_bn, kind, union, upazila, village, source, source_title}}`, with no coordinate and no `id` |

The key is `(work_id, part)`, with an index on `work_id` and a gist index on `geom`.
`bld.about_would` has the same shape. `swap.sh`'s required list (line 23) gains `work_about`.

**`etl.about_rows(p_candidates regclass)`** (`00_rules.sql`, cases in `etl/build/test_rules.sql`):
- reads `etl.loc_site_placements(p_candidates)`, `pub_next.record`, `pub_next.record_place` (the best
  P3/P4 per record, as 37's `best`), `bld.place_up`, `pub_next.place`, `pub_next.work` (`site_kind`),
  `pub_next.work_place` (no P1/P2), `gz.feature`, `gz.source`;
- applies rules 1-10 of the spec (rules 11 and 12 added by card AH2c);
- returns one row per (work, part).

The two small helpers it uses each get a `test_rules.sql` case: `etl.about_list_ok(source_id, ext_ids,
lists jsonb)` and `etl.near_place_centre(geom)` (30 m, the 30_place centre set).

**Read on live (orchestrator), never written by a card:** `app.loc_answer` (the import),
`app.loc_gate_eval` (the read), `app.loc_gate` (the gate opens through the guard).

## 4. Routes and screens

| | Server / client | Change |
|---|---|---|
| `/api/tiles/works/{z}/{x}/{y}` | server | adds the source layer `about` (zoom 12 and up, `WORKS_MAX_ZOOM` overzoom as the others). Feature props `rid`, `st`, `wt`, `ls`. While the switch is off the layer is not cut. Same cache key, plus the switch's state, so a flip never serves a stale tile |
| `/` map | client island | marker layer, disc on select, tap → existing work preview, legend row |
| `/w/[recordId]` | server | badge second line, mini-map ring and disc, `AboutHere` block in place of `PlaceHint`, "how we know" sentence |
| story sheet (`src/app/@story`, `src/components/story`) | server | place line |
| `/data` | server | the second number, the wording of `content.ts` 282 and 294, one sources sentence |
| place pages (`PlacePrecision`) | server | the second number for the place |

The new server reader is `src/lib/data/about.ts`:
- `getAboutForWork(workId)` returns rows for one work;
- `aboutCounts()` and `aboutCountForPlace(placeId)` are memoised until the next build, as
  `precisionShares` is;
- every function returns empty while the switch is off.

## 5. The switch

- **Name:** `DESHMAP_ABOUT_HERE=on`. It is read by `aboutHere()` in `src/lib/switches.ts` (+ test,
  as `netPagesFeed`).
- **What it hides while off:** the tile layer, the legend row, the work page's line, block, mark and
  sentence, the story line, and both counts. Data still builds; the gate decides the data.
- **"Off = as before"** is proved by `e2e/about-off.spec.ts` (A1). It is the fixture e2e with the
  switch off: the map tiles have no `about` layer, the work page of a fixture work shows the place
  hint and no about block, and /data has no line. `pnpm test` runs it with the normal suite. The
  nightly with the gate closed must print the same checks as before plus the new ones, all 0.

## 6. Cards

Sizes are the house figure: **about 0.45M tokens for the builder, about half that for the review**.
L is a card of about 0.6M plus 0.3M review.

| # | Card | Makes true | Runs beside | Lock | Size | Builder + review |
|---|---|---|---|---|---|---|
| AH1 | Gate, list rule, read bar | (gate exists, closed) | — | no | S | 0.35M + 0.15M |
| AH2 | Build step 65 and the table | A8, A9, rules 1-10 | AH5 | no (deshmap_test mocks); a live dry run of step 65 only by the orchestrator under the lock | L | 0.6M + 0.3M |
| AH3 | Nightly checks | (checks of section 6 of the spec) | AH4, AH6, AH7 | no | M | 0.45M + 0.22M |
| AH4 | The read tool | (section 9 of the spec, the read can run) | AH3, AH6, AH7 | no | M | 0.45M + 0.22M |
| AH5 | Server: tile layer, about reader, switch, e2e fixture | A1 (off), A11 (tile) | AH2 | no | M | 0.5M + 0.25M |
| AH6 | Map: ring, disc, legend, taps, and the CLAUDE.md rule | A2, A3, A4, A5, A6, A12, A13 | AH3, AH4, AH7 | no | L | 0.6M + 0.3M |
| AH7 | Work page and story sheet | A7, A11 (texts) | AH3, AH4, AH6 | no | L | 0.6M + 0.3M |
| AH8 | Counts: /data and place pages | A10 | AH9 | no | S | 0.3M + 0.15M |
| AH9 | Docs for the switch going on | (section 15 of the spec) | AH8 | no | S | 0.3M + 0.15M |

Order: AH1 → (AH2 ∥ AH5) → (AH3 ∥ AH4 ∥ AH6 ∥ AH7) → (AH8 ∥ AH9). Cards side by side touch different
files (below):
- AH6 writes `map` words and AH7 writes `loc` words, so their message files differ.
- AH5 creates `src/lib/loc/about.ts` (words keys, credits, `DISC_M = 1000`, `ABOUT_MIN_ZOOM = 12`);
  AH6 and AH7 only import it.

No card needs the refresh lock: every build test runs on `deshmap_test` mock tables in a rolled-back
transaction (the `loc.int.test.ts` pattern). The live runs are the orchestrator's (section 6b).

Every card:
- words in bn and en;
- 360 px and 44 px targets;
- `about-off` and the normal suite still pass;
- with the gate closed, nothing visible and the nightly identical (apart from the new checks, all 0);
- no coordinate, feature id or real person's name in tests or docs; tests use made-up points;
- no edit to `loc_agent_rules.sql`, `36_locate.sql`'s payload, `src/lib/loc/prompt.ts`, `item.ts`,
  or `etl.loc_prompt_version()`;
- the private-name grep before pushing.

**AH1: gate, list rule, read bar.**
- Goal: the gate row (closed), the list rule, and a gate-eval script that can judge strata.
- Read: migrations 300 (gates, guard), 310, 311; `etl/build/loc_gate_eval.sh` 1-70; `test_rules.sql`
  near the `hint_source_ok` case (847); LOCATE "Gates".
- Touch:
  - `db/migrations/312_agent_site_about_gate.sql`;
  - `etl/build/00_rules.sql`: `etl.about_list_ok(source_id text, ext_ids jsonb, lists jsonb)`. True
    for `nsdi`, for `osm` unless its `source`/`source_name` tag holds "lged", and for `dghs_loc`, each
    only when named in `lists`. Never true for `deshmap_pin` or `lged_edu`, whatever `lists` says;
  - `etl.near_place_centre(geom)`;
  - `etl/build/test_rules.sql` (cases);
  - `etl/build/loc_gate_eval.sh`: judge `stratum_wrong_max` against `detail.strata` (`{"nsdi":
    {"n":140,"wrong":1},…}`). A threshold naming it with no strata in the detail fails, as
    `typed_conflict_max` does. a new `etl/build/loc_gate_eval.test.sh` covers pass, fail, and a missing
    detail. The script names the database `deshmap` (line 36): the test needs a `LOC_GATE_DB` override
    (default `deshmap`) so it can run against `deshmap_test`.
- Tests first:
  - `test_rules.sql`: `about_list_ok` for each list and the two never-lists, an LGED-tagged OSM
    point, DGHS left out of `lists`;
  - `near_place_centre` at 10 m and 50 m from a mock centre;
  - the gate-eval cases;
  - `migrate` on `deshmap_test`, after which the row is closed and an update to `enabled = true`
    without an eval is refused (guard).
- Out of bounds: any step file, any page.

**AH2: build step 65 and the table.**
- Goal: `etl.about_rows`, `etl/build/65_about_here.sql` making `bld.about_would` always and
  `pub_next.work_about` only while `agent_site_about` is on; `swap.sh`'s required list.
- Read: `37_loc_agent.sql` whole (115 lines); `loc_agent_rules.sql` `loc_site_placements` and
  `loc_landmark_only`; `40_work_place.sql` 277-299 (record_place); `50_work.sql` where `site_kind` and
  the kept items are set; `60_firm_office.sql` head; `src/lib/loc/loc.int.test.ts` (mock tables);
  LOCATE "Method 7" decision rule and step 37 bullets.
- Touch:
  - `etl/build/00_rules.sql` (`etl.about_rows`);
  - new `etl/build/65_about_here.sql`;
  - `etl/build/swap.sh` 23;
  - new `src/lib/loc/about.int.test.ts`;
  - `etl/build/test_rules.sql` (any pure helper);
  - if R2 has merged: `etl/build/from.sh`'s `steps` line, the `65_about_here needs / makes /
    outside` lines and the `start 65` lines, with `steps.test.ts` passing.
- Tests first, in `about.int.test.ts` on `deshmap_test` mock `pub_next`/`bld`/`gz`/`app` tables in a
  rolled-back transaction:
  - gate closed: no `work_about` rows and the right `about_would` rows;
  - gate open: one row per would row;
  - each of rules 2-10 refuses its case: a `deshmap_pin` pick, an `lged_edu` pick, an LGED-tagged
    OSM pick, a flagged DGHS point, a centre point, a landmark title, outside the union by 3 km, a
    feature shared across two unions, a work with a P1 row, a work with step 52's `road_named` P2, a
    purchase, a two-part work with one part, two records of one work picking different features;
  - a two-part work with both parts gives 2 rows;
  - two records agreeing give 1 row;
  - "same rule as step 37": with `agent_site` forced on too, every P1 `agent_site` row of step 37
    (run on the same mocks) has its `(record, feature)` among `etl.about_rows` before rules 2b
    (lists) and 4 (centre);
  - the `how` has no coordinate (`\d{2}\.\d{4,}`) and no `id` key.
- Out of bounds: `37_loc_agent.sql`, `loc_agent_rules.sql`, `36_locate.sql`, anything in `src/app`.

**AH3: nightly checks.**
- Goal: the checks listed under section 7 "The nightly checks", as a new part `aboutHere()` of step `locationEngine` in
  `etl/check/reconcile.ts` (`STEPS` 2427: `['locationEngine', [locationEngine, aboutHere]]`).
- Read: `reconcile.ts` 152-170 (`add`), 1608-1625, 1711-1745 (method 3's checks as the model),
  1769-1800 (method 7's), 2420-2445; DATA "Checks".
- Touch: `etl/check/reconcile.ts`; DATA "Checks (`etl/check/reconcile.ts`, `pnpm test:data`)" list.
- Tests first: each check's SQL is run by `about.int.test.ts`'s mock fixture (exported as
  `ABOUT_CHECKS` SQL strings with the schema as a parameter). It is 0 on the clean fixture and 1 on
  a planted bad row per check.
- Then: `etl/check/run.sh pub --only locationEngine` read-only on live (all new checks 0, since
  `work_about` is empty or missing; the missing case is reported as "not built yet", not a failure,
  until the first build with step 65).
- Out of bounds: other units' checks.

**AH4: the read tool.**
- Goal: `pnpm loc:about sample --seed dm-about-read-1 --n 200 --floor 30 [--test-db]` and
  `pnpm loc:about score <dir> [--record]`.
- `sample` reads `bld.about_would`, leaves out items in `app.loc_audit`, in a file under
  `$DESHMAP_EXPORT_DIR/loc/about/` already, and the identity-audit and Overture-read item lists the
  orchestrator passes (`--exclude <file>`). It writes two files, `-a` and `-b`, in their own orders,
  with the item text as `renderItem` masks it plus the institution's list names, kind, village,
  union and upazila and the list's title. It never writes a coordinate, distance, feature id, score
  or stratum.
- `score` reads the two answer files (`{item, q1: yes|no|unsure, q2: no|yes|unsure, note}`). Notes
  are validated as reader notes (no position, no link). It computes right / wrong per item and the
  strata, prints them, and with `--record` calls `etl/build/loc_gate_eval.sh agent_site_about
  hand_read_200 <n> <right> "<note>" '<detail with strata>'`.
- Also the sheet for the two readers, `docs/specs/about-here/READ-SHEET.md`: the two questions and
  the right/wrong rule, word for word from SPEC section 9.
- Read: `scripts/loc-export.ts`, `scripts/loc-gate.ts`, `scripts/loc-common.ts`, `src/lib/loc/item.ts`
  (`renderItem`, by import), `src/lib/loc/validate.ts` (note rules), `src/lib/loc/files.ts`
  (`claimFiles`).
- Touch: new `scripts/loc-about-read.ts`; new `src/lib/loc/about-read.ts` (+ test: `drawSample` seeded
  order and floors, `scoreRead` both-right rule, unsure and missing are wrong, strata); `package.json`
  (script); the sheet.
- Tests first:
  - `about-read.test.ts`: the same seed gives the same sample, another seed a disjoint one when asked
    with `--exclude`;
  - floors met;
  - no coordinate, feature id or `s_name` in a written line (the masking test of `item.test.ts`
    applied to the output);
  - the score's strata;
  - a dry run on `deshmap_test` against a mock `bld.about_would`.
- Out of bounds: `prompt.ts`, `item.ts`, `validate.ts` (imported, never edited).

**AH5: server: tile layer, about reader, switch, e2e fixture.**
- Goal: the `about` layer in `worksTile`, `src/lib/data/about.ts`, `aboutHere()`, the fixture branch,
  `src/lib/loc/about.ts` (shared constants and the list's credit keys).
- Read: `src/lib/map/server/tiles.ts`, `tile-schema.ts`, `src/app/api/tiles/[layer]/[z]/[x]/[y]/route.ts`,
  `src/lib/map/server/map.int.test.ts`, `src/lib/switches.ts` (+ test), `src/lib/auth/send/file.ts` 1-20,
  `src/lib/data/memo.ts`, `playwright.config.ts` 30-50.
- Touch:
  - `tiles.ts`: `worksTile` gains `layer(SOURCE_LAYER.about, …)` from `pub.work_about a join
    pub.work w … join pub.work_place wp on wp.work_id = a.work_id and wp.seq = 1 where not exists
    (P1/P2 of a.work_id) and ${cond}`, z ≥ 12, while the switch is on; and the header comment, "only
    precision 1 is ever a point", gains the marker sentence;
  - `tile-schema.ts`: `SOURCE_LAYER.about`, `ABOUT_PROPS = { list: 'ls' }`;
  - the route: the cache key holds the switch;
  - `src/lib/switches.ts` (+ test);
  - new `src/lib/data/about.ts` (+ `about.int.test.ts` read-only on live: empty while the gate is
    closed, and tolerant of a missing table);
  - new `src/lib/loc/about.ts` (+ test: credit key by list, unknown list gives no credit);
  - new `src/lib/data/about-fixture.ts` (+ test: dead without `DESHMAP_E2E=1` in production);
  - `e2e/fixtures.ts` (the fixture writer); `playwright.config.ts` (`E2E_ABOUT`);
  - new `e2e/about-off.spec.ts`;
  - `.env.example` (the name).
- Tests first:
  - `map.int.test.ts` "the works tile has no about layer while the switch is off";
  - "a marker whose work has a P1 row is not in the tile" (fixture rows through the unnest path, a
    real P1 work id read from `pub`);
  - "tile features carry only rid, st, wt, ls";
  - `about-off.spec.ts`.
- Out of bounds: the map client, the pages.

**AH6: map: ring, disc, legend, taps, and the rule.**
- Goal: the marker as the spec draws it, the legend row, taps.
- `CLAUDE.md` "Location honesty" gets the new bullet word for word (SPEC section 15), with the matching
  comment in `glossary.ts` 206 ("Only 'pin' and 'line' may ever put a mark…": "a work pin; the
  about-here marker is not a precision shape").
- Read: `data-layers.ts` 60-130, 440-630, 676-707; `images.ts`; `MapLegend.tsx`; `tap.ts` (+ test);
  DESIGN "The map" and "Saying how sure a position is"; `e2e/map-taps.spec.ts`,
  `e2e/map-screenshots.spec.ts`. MapLibre 6 docs (Context7) for `icon-overlap`, `symbol-sort-key`,
  dashed image painting, `circle-radius` with `interpolate exponential 2`.
- Touch:
  - `src/lib/map/images.ts` (+ test: `dm-ring:<theme>:<stage>` id round-trip; painted size 18 px at
    ratio 1; no glyph);
  - `src/lib/map/data-layers.ts` (`LAYERS.about`, `LAYERS.aboutDisc`, the layer order, tap layers
    360, `applyDataState` for the selected disc) (+ `data-layers.test.ts`: min zoom 12, overlap
    never, below chips, disc radius expression equals 1,000 m at zoom 0 and 22, the disc filter is
    the selected record);
  - `src/lib/map/tap.ts` if a marker needs its own rank (pin > road > marker > chip);
  - `src/components/map/MapLegend.tsx`;
  - `src/lib/i18n/messages/{bn,en}/map.ts` (`legend.about`, `about.aria`);
  - `CLAUDE.md`; `src/lib/i18n/glossary.ts` comment;
  - `src/lib/map/home-view.ts` / `map-return.ts` where a link frames a work: the zoom cap of 14 for a
    marker (+ test).
- Tests first:
  - `e2e/about-map.spec.ts` at 360×740 with the fixture and the switch on (bn, en, light, dark):
    ring visible from 12, not at 11 (A2);
  - a pin and a marker 5 m apart: the pin is drawn and takes the tap (A3);
  - a tap on the ring opens the preview (A4);
  - after the tap the disc is there, and at zoom 17 no ring is drawn smaller than 18 px (A5);
  - the legend row at the union tier (A6);
  - the aria label (A12);
  - "Show us" opens the pin flow with no request carrying a position (A13; the request log is
    inspected).
  - Screenshots go to the record folder.
- Out of bounds: the work page, counts, the build.

**AH7: work page and story sheet.**
- Goal: the badge's second line, the mini-map ring and disc, the `AboutHere` block (replacing
  `PlaceHint` for the work), the "how we know" sentence, the story place line.
- Read: `src/app/w/[recordId]/page.tsx` 110-160 and 270-310; `MiniMap.tsx`; `minimap.ts` 183-200;
  `minimap-data.ts` 90-140 (the frame must hold the marker: `boundsOf` gains its point);
  `PlaceHint.tsx`; `HowWeKnow.tsx`; `how.ts` 489-613; `src/components/story/story-facts.ts` 70-180,
  `Story.tsx`; the home sheet's work preview (`src/components/shell/HomeSheet.tsx`, where it writes
  the precision badge); DESIGN "The place hint".
- Touch:
  - new `src/components/work/AboutHere.tsx`;
  - `MiniMap.tsx` (mark kind `ring`, the disc as an SVG circle of the projected 1 km);
  - `minimap.ts` (+ test: `discRadius(proj, metres)`);
  - `minimap-data.ts`;
  - `page.tsx`;
  - `how.ts` (+ test: `aboutLine(row, lang, t)`; `howLine` untouched for `work_place` rows);
  - `story-facts.ts` (+ test);
  - `Story.tsx`; `HomeSheet.tsx` (the preview's place line);
  - `src/lib/i18n/messages/{bn,en}/loc.ts` (`about.*` keys, section 8 below).
- Tests first:
  - `how.test.ts` "the about line names the list's name, never a coordinate";
  - `story-facts.test.ts` "a work with a marker reads 'About here, not exact'";
  - `minimap.test.ts` disc radius;
  - `e2e/about-work.spec.ts` at 360×740 (bn, en): badge plus second line, ring on the small map,
    block with three links and the credit, no place-hint block, the "how we know" sentence (A7);
  - no coordinate, feature id or label in the page text (A11);
  - the off case is covered by `about-off.spec.ts`.
- Out of bounds: map client, counts.

**AH8: counts: /data and place pages.**
- Goal: the second number in two places and the honest wording.
- Read: `src/app/data/_lib/stats.ts`, `src/app/data/page.tsx` 110-140, `content.ts` 270-300,
  `PlacePrecision.tsx`, `profiles.ts` (`getPlacePrecision`), `place.ts` messages 98-114.
- Touch:
  - `src/lib/data/about.ts` (`aboutCounts`, `aboutCountForPlace`: works with ≥ 1 row and no P1/P2,
    counted by the work's best place's union, upazila and district);
  - `src/app/data/page.tsx`; `content.ts` (282, 294 and the sources sentence);
  - `PlacePrecision.tsx`;
  - `src/lib/i18n/messages/{bn,en}/place.ts` (`precision.about`, and `precision.how` rewritten:
    "… No work is ever put on a guessed point; an 'about here' mark sits only at the institution's
    own point on a list" in bn and en);
  - `src/lib/i18n/messages/{bn,en}/data.ts` if the /data words live there.
- Tests first:
  - `about.int.test.ts` (read-only) for the count shape;
  - `e2e/about-counts.spec.ts` with the fixture: the P1-P6 bars equal to the switch-off run, and one
    line with the fixture's count (A10).
- Out of bounds: the map, the work page.

**AH9: docs for the switch going on.**
- Goal: every doc section in SPEC section 15 rewritten to say how things are (not a "fix round"
  append).
- Also: DATA's §3 table row and the checks list; LOCATE's method 7 part "About here (card AH)" with
  the rule, the read's result, the distance table and the upgrade path; ARCHITECTURE "The map route"
  and "No data giveaway"; `docs/specs/README.md` row; DESIGN "Words".
- Read: only those sections (`grep -n '^#'` then `sed -n`).
- Touch: the docs only. LOCATE must stay readable at its size (196 KB): the new part is under 6 KB,
  with the distance table moved there from this spec.
- Tests: `pnpm lint` (markdown links), and the docs' own size note in `docs/README.md` if a doc
  crosses 100 KB.

## 6b. Order of operations on live (the orchestrator only)

A checklist. No card does any of this.

1. Merge AH1 to `main`. Deploy in an idle window (deploy script; no DeshLoop job running).
   `pnpm db:migrate` applies 312. Check `select enabled from app.loc_gate where method =
   'agent_site_about'` = false.
2. Merge AH2, then AH5, and deploy. The site is unchanged: the switch is off and `pub.work_about` is
   missing; the about reader tolerates that.
3. **Full refresh by hand** (never wait for the 07:10 timer; one heavy build at a time). It builds
   step 65: `work_about` is empty, `about_would` is empty (no answers live). The nightly passes,
   with the new checks at 0. Swap.
4. **Live import of the readers' answers** (the owner's second ruling): copy the answer files of the
   reader run to the live export folder and run a whole-folder `pnpm loc:import` against `deshmap`.
   - Expect about 17,430 of 17,439 accepted items on current hashes (the coordinator matched 17,430
     to live hashes after the 10:17 swap).
   - Note what the import prints: decisions per task and the audit draw. Store only; nothing draws.
5. **Refresh again** (from step 36 with R2 when merged, else full) so step 65 fills `about_would`.
   Note its count by list. Expect about 16,000-16,900 works after the exclusions; compare with the
   test database's 17,439 items less `deshmap_pin` 194. The nightly passes and `work_about` is still
   empty. Swap.
6. Merge AH3, AH4, AH6, AH7, AH8 as they pass and deploy. The switch is still off.
7. **The read:** `pnpm loc:about sample --seed dm-about-read-1 --n 200 --floor 30 --exclude <audit and
   Overture item lists>`. Start two fresh reader sessions, one file each. Then `pnpm loc:about score
   … --record`. The gate opens only if 192 of 200 are right and no stratum has more than 2 wrong.
   - On a fail: read the wrongs, write a card for the rule found, then a second read on
     `dm-about-read-2`.
   - After two fails, stop and go to the owner.
8. **The refresh that draws:** from step 65 (R2) or full. `pub.work_about` is filled; the nightly
   passes (new checks 0); swap. The switch is still off: nothing is visible.
9. **Walk**: a dev server on its own port with `DESHMAP_ABOUT_HERE=on`, at 360×740, bn and en, light
   and dark, against A1-A13. Screenshots go to the step's record folder. Merge AH9 after the walk.
10. **Owner told**: what to open and what changed. Then on the owner's go, add `DESHMAP_ABOUT_HERE=on`
    to the settings file and restart `deshmap-web`.
    - Rollback: delete the line and restart (immediate).
    - Or close the gate (`etl/build/loc_gate_eval.sh` with a failing record, or an `update … set
      enabled = false`, which the guard allows), then refresh.

## 7. Tests: which test proves which check

| Check | Test |
|---|---|
| A1 | `e2e/about-off.spec.ts` (AH5); `map.int.test.ts` "no about layer while off" |
| A2 | `e2e/about-map.spec.ts` "ring from zoom 12, not 11, both themes" (AH6); `images.test.ts`, `data-layers.test.ts` |
| A3 | `e2e/about-map.spec.ts` "pin over marker takes the tap"; `data-layers.test.ts` layer order |
| A4 | `e2e/about-map.spec.ts` "tap opens the preview with the four parts" (AH6, words from AH7's `story-facts`) |
| A5 | `e2e/about-map.spec.ts` "disc after tap; no closer than 14 from a link"; `home-view` test |
| A6 | `e2e/about-map.spec.ts` "legend row at the union tier" |
| A7 | `e2e/about-work.spec.ts` (AH7) |
| A8 | `about.int.test.ts` rule 8 cases (AH2); `map.int.test.ts` "P1 work's marker not in the tile" (AH5); nightly "markers on works drawn exactly" (AH3) |
| A9 | `about.int.test.ts` two-part cases (AH2); `e2e/about-map.spec.ts` two rings for the fixture's two-part work |
| A10 | `e2e/about-counts.spec.ts` (AH8) |
| A11 | `map.int.test.ts` "tile props are rid, st, wt, ls"; `e2e/about-work.spec.ts` text scan; nightly "about-here facts holding coordinates" |
| A12 | `e2e/about-map.spec.ts` aria |
| A13 | `e2e/about-map.spec.ts` request log on "Show us" |

### The nightly checks (AH3)

Existing checks, reviewed against this design:
- **Unchanged, and still true because markers are not in `work_place`:**
  - "geometry only on P1 / P2 rows (and on all of them)" (395);
  - "purchases drawn as a pin or line" (1834);
  - "location-engine rows of a method whose gate is closed" (1622);
  - "pins within 30 m of a place centre" (869);
  - "R1 place rows drawn as a pin or line (none of these sources gives one)" (2220);
  - "agent pins without two agreeing readers on the current hash" (1779);
  - "agent site items: written by step 36 and kept by step 50 for current works" (1798);
  - "agent items whose hash is not current, without a work, or not of a current work" (1804);
  - "excluded column / table names in src / pub (and detail keys)" (1409). The new table's name and
    columns must pass it.
- **None changes.** That is decision 1's point.

New, in `aboutHere()`:

| Label | Fails when |
|---|---|
| `about-here markers while the about-here gate is closed` | any `work_about` row and `agent_site_about` not enabled |
| `about-here markers without two agreeing readers on the current hash` | a row with no `accepted`, `labels >= 2` decision for its record and feature (as 1779) |
| `about-here markers from an excluded list` | `list` not in the gate's `lists`, or the feature is `deshmap_pin:%` / `lged_edu:%`, or an OSM feature tagged LGED |
| `about-here markers on works drawn exactly` | a `work_about.work_id` with any `work_place.precision <= 2` |
| `about-here markers on purchases` | the work's `site_kind = 'purchase'` |
| `about-here markers within 30 m of a place centre` | as 869, on `work_about.geom` |
| `about-here markers without their list, licence, feature or facts, or not a point` | null `list`, `licence`, `feature_id` or `how`, or `geometrytype(geom) <> 'POINT'` |
| `about-here markers not at their feature's own point` | `not st_equals(a.geom, gz.feature.pt)` (never moved) |
| `about-here markers whose feature is gone, flagged or not a site` | as 1744 plus flags |
| `about-here markers where the landmark rule holds` | `etl.loc_landmark_only(kind, title)` true for the record's title |
| `about-here markers where a look-alike fits the work's words better than the institution` | `etl.about_alike_fits_better(payload, feature)` true for the marker's item (rule 11, both halves, card AH2c) |
| `about-here markers whose location words name another district` | `etl.about_district_elsewhere` true for the item's location words, the schema's district names and the work's own union and upazila names (rule 12, card AH2c) |
| `about-here markers outside the work's finest place, or far outside their record's` | outside the outline of the work's union, pourashava or upazila (no allowance: tightened 25 Dec 2026) |
| `about-here features marking works whose places differ` | one feature in rows of two different best places |
| `about-here works with only some of their parts` | `count(*) < n_parts` per work |
| `"about here" facts holding coordinates` | `how::text ~ '\d{2}\.\d{4,}'` or a `how -> 'feature' -> 'id'` |

It also prints, without failing: `about_would` and `work_about` counts by list.

## 7b. Words (bn / en), all new keys

`loc` (AH7):

| Key | bn | en |
|---|---|---|
| `about.name` | প্রায় এখানে | About here |
| `about.notExact` | প্রায় এখানে, ঠিক এখানে নয় | About here, not exact |
| `about.badgeLine` | প্রায় এখানে: {name} | About here: {name} |
| `about.lead` | কাজটি {name}-এ। {list} প্রতিষ্ঠানটিকে এখানে দেখায়। | The work is at {name}. {list} shows the institution here. |
| `about.notChecked` | মাঠে যাচাই করা হয়নি | Not checked on the ground |
| `about.caveat` | মাঠে যাচাই করা হয়নি। একই প্রতিষ্ঠানকে দুটি তালিকা সাধারণত এক কিলোমিটারের মধ্যে দেখায়, কখনো আরও দূরে। | Not checked on the ground. Two lists usually put the same institution within a kilometre of each other, sometimes further apart. |
| `about.how` | দুটি আলাদা যন্ত্র-পাঠে কাজের লেখা পড়ে একই প্রতিষ্ঠান বাছাই করা হয়েছে: {name}। প্রতিষ্ঠানটির জায়গা শুধু {list}-এ আছে, তাই চিহ্নটি "প্রায় এখানে", পিন নয়। | Two separate machine readings of the work's texts chose the same institution: {name}. Only {list} gives its position, so the mark says "about here", not a pin. |
| `about.ask` | ঠিক জায়গাটি জানেন? দেখিয়ে দিন | Know the exact spot? Show us |
| `about.wrong` | প্রতিষ্ঠানটি ভুল? জানান | Wrong institution? Tell us |
| `about.list.short.{nsdi,osm,dghs_loc}` | এনএসডিআই · ওপেনস্ট্রিটম্যাপ · ডিজিএইচএস | NSDI · OpenStreetMap · DGHS |
| `about.list.long.{nsdi,osm,dghs_loc}` | বাংলাদেশ জরিপ অধিদপ্তরের তালিকা (এনএসডিআই) · ওপেনস্ট্রিটম্যাপ · স্বাস্থ্য অধিদপ্তরের তালিকা (ডিজিএইচএস) | the Survey of Bangladesh's list (NSDI) · OpenStreetMap · the health directorate's list (DGHS) |
| `about.credit.{osm,nsdi,dghs_loc}` | ◯ জায়গার অবস্থান: © OpenStreetMap অবদানকারীরা · … বাংলাদেশ জরিপ অধিদপ্তর (এনএসডিআই) · … স্বাস্থ্য অধিদপ্তর (ডিজিএইচএস) | ◯ Position: © OpenStreetMap contributors · … Survey of Bangladesh (NSDI) · … Directorate General of Health Services (DGHS) |

`loc` too, not `map`, which every page gets (AH6):
- `about.legend`: bn প্রায় এখানে — প্রতিষ্ঠানের জায়গা, ঠিক নয়; en About here — at the institution,
  not exact.
- `about.aria`: bn {headline}: প্রায় এখানে, ঠিক নয়; en {headline}: about here, not exact.

`place` / `data` (AH8):
- `precision.about`: bn এর বাইরে {n}টি কাজ "প্রায় এখানে" চিহ্নে দেখানো: যে প্রতিষ্ঠানের নাম লেখা
  আছে তার জায়গায়, ঠিক স্থান নয়। এগুলো "সঠিক স্থান"-এর হিসাবে নেই।; en Besides these, {n} works show
  an "about here" mark: at the institution they name, not at an exact spot. They are not counted as
  exact.
- `precision.how`, rewritten:
  - bn: জায়গা আসে সরকারি পাতায় লেখা ঠিকানা, রাস্তার নম্বর আর কাজের বিবরণ থেকে। কোনো কাজকে আন্দাজে
    মানচিত্রের কোনো বিন্দুতে বসানো হয় না; "প্রায় এখানে" চিহ্ন বসে শুধু কোনো তালিকায় প্রতিষ্ঠানের
    নিজের জায়গায়।
  - en: Places come from the address, the road number and the description written on the official
    pages. No work is ever put on a guessed point on the map; an "about here" mark sits only at an
    institution's own point on a list.

## 8. Risks

1. **The read fails on a rule nobody has written yet** (as the landmark rule surfaced on 25 Dec: 8 of
   10 wrong audits).
   - Mitigation: question 2 is built to find exactly that. The orchestrator reads every wrong, and a
     second fresh seed is pre-registered.
   - The strata floor stops a bad small list hiding in a good big one. D1/D4 let one list be dropped
     without code (the gate's `lists`).
2. **The two copies of the eligibility rule drift**: step 37's `ok` and `etl.about_rows`.
   - Mitigation: the "same rule as step 37" integration test (AH2), and the nightly re-checks every
     rule on the output (AH3).
   - When the Overture card or `agent_site` changes step 37, that test fails until `about_rows`
     follows.
3. **Hourly drift and missing tables.** The hourly update gives a work a pin, or moves it to another
   work id, between builds. Or a `pub` built before step 65 has no `work_about`.
   - Mitigation: the tile joins `work_place` live and drops markers on drawn works (decision 5). A
     marker whose work id is gone simply does not join.
   - `src/lib/data/about.ts` and the tile tolerate a missing table (`to_regclass`, memoised per data
     version).

What would make the plan wrong:
- The owner rules D1 "no DGHS" after the read has sampled DGHS: re-score without that stratum? No:
  the read is pre-registered with DGHS in, so a fresh read is needed. Asking D1 before step 7 avoids
  that.
- The R2 step table lands with a different shape. AH2 then follows whatever `steps.test.ts` demands.
- MapLibre 6 cannot paint a dashed ring image crisply at 18 px on a low-density phone. Then AH6 falls
  back to a solid 2 px ring with a 6 px gap, still hollow and glyph-less, and says so.

## 9. Measured

Filled in as cards finish (builder own / harness; reviewer; fix).

| Card | Builder tokens | Reviewer tokens | Fix tokens | Notes |
|---|---|---|---|---|
| AH1 | | | | |
| AH2 | | | | |
| AH3 | | | | |
| AH4 | | | | |
| AH5 | | | | |
| AH6 | | | | |
| AH7 | | | | |
| AH8 | | | | |
| AH9 | | | | |

**Planned:**
- 9 cards: builders about 4.15M and reviews about 2.0M, so about 6.2M.
- One fix round on about a third of them: +0.6-1.0M.
- The two read sessions: 2 × about 0.2M.
- The walk: about 0.3M.
- **Total about 7-8.5M tokens. Range 6-10M.** The high end is two failed reads and a rule card.
- The step's own history suggests the high half. Network step 2's cards ran about 1.5× their sizes
  where screens were involved, and AH6/AH7 are screens.

**Elapsed:**
- About 1.5 working days of cards in four waves (AH1 half a day; AH2 ∥ AH5; then four side by side;
  then two).
- Plus two full refreshes (about 2 h 40 min each today; less with R1/R2), the read (about 2 h with
  both readers and scoring) and the drawing refresh.
- About 2.5-3 days from the first card to the switch going on, if the first read passes.
