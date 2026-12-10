## Round 2, L1: location methods 0-2 (typed coordinates, cited road IDs, purchases)

One commit on `main` (paths: `etl/**`, `docs/DATA.md`, `docs/LOCATE.md`, `src/lib/loc/`,
`src/lib/data/works.ts`, the work page and `src/components/work/HowWeKnow.tsx`, the tiles' `bs`
property, i18n `loc`, one e2e test). Method numbers are docs/LOCATE.md's: 0 typed coordinates,
1 cited LGED road IDs, 2 purchases (the brief's "(0), (2), (3)" are the design's numbers).

**State on 10 Dec 2026, 20:32 Dhaka:** `pub` rebuilt with this code (`etl/build/build.sh`, then
`build.sh --from 30` and `--from 40` after fixes, all under the refresh lock), checked
(`etl/check/run.sh pub_next`: **99 passed, 0 failed**) and swapped (`etl/build/swap.sh`).
Gates in `app.loc_gate`: `typed_coords` **on**, `purchase` **on**, `road_cited` **off** (failed its
measurement). **The nightly refresh at 07:10 runs the deployed code** (`~/services/deshmap/app`),
which does not have these steps: until this commit is deployed, the next nightly `pub` loses the
new pins, `site_kind` and the office places (the app reads them through `to_jsonb` and simply shows
less; nothing breaks). The hourly tender update keeps working (rules fingerprint matches).

### What was built

1. **Method 0, typed coordinates the warehouse did not read** (gate on).
   - `etl.typed_coords(t)` in `00_rules.sql`: every written form in docs/LOCATE.md (labels with a
     space before the colon, misspelt or run together, degree signs, DMS, N/E before or after, "Lat/
     Long", bare pairs, "GPS x, y", Bangla digits and words, several pairs); refuses DMS with 60+
     minutes or seconds and lone latitudes; returns `form` and the box test `in_bd`.
   - `30_place.sql`: `bld.title_gps` keeps every pair from titles and descriptions with a status;
     the `new` ones join the warehouse's points through the view `bld.wl` (`place_seq` 100+, evidence
     `gps_text`, source `title_gps`, method `typed_coords`, licence `public_record`) and pass every
     existing pin check.
   - **Added after measuring (not in the design):** a pair must lie within about 2 km of an upazila
     the record's text names (warehouse or DeshMap reading), else in a named district, else in the
     office's district. 7,407 of 13,459 new pairs failed that; read by hand they are wrong
     coordinates ("Taltali Upazila, Barguna" typed with a point 313 km away in Sherpur). Swapped pairs
     (134) are not used until the owner decides.
   - Two pin-pipeline fixes the new pins exposed: a pin inside the named union's own outline but under
     another upazila's outline is listed under the named union; a multi-site title's pin is listed
     under the one named union within 2 km. The reading's district comes from a pair in the office's
     district first.
2. **Method 1, cited LGED road IDs** (built, **gate off**).
   - `etl/places/build_road.sql` builds all 70,377 LGED road codes (was 25,627); `check.sql`,
     `swap.sql` follow.
   - `etl.road_ids(t)`; `36_locate.sql` (new step) with `bld.road_prefix` (prefix → upazilas from the
     map) and `bld.road_cite_judged` (every citation and its status); rows only while the gate is on.
3. **Method 2, purchases** (gate on).
   - `etl.is_purchase(nature, work_type, title)` + `etl.installed_at_site`; `pub.work.site_kind`
     (`50_work.sql`).
   - `etl.read_place()`: the sharpening matcher moved out of `35_sharpen.sql` as a set function over
     `bld.rp_in` → `bld.rp_out` (deviation from `read_place(text, district_id)`: sharpening reads a
     million texts); 35 uses it with identical picks (compared on every record still read).
   - `60_firm_office.sql`: `pub.office.place_id`, `place_precision`, `place_evidence` from the
     office's address, else its name, else the printed district.
4. **New `work_place` / `record_place` columns**: `method`, `feature_id`, `licence`, `role`,
   `stretch_m`, `how`, `corroborated_by` (steps 30, 36, 40, 50).
5. **App:**
   - `src/lib/loc/how.ts` (+ 14 tests): `parseHow`, `parseStretch`, `basisOf`, `BASIS_SQL`, `howLine`
     / `howLines`, `purchaseLines`; words in i18n `loc` (bn/en).
   - `getWork` reads the new columns through `to_jsonb`, so an older `pub` still works:
     `WorkPlace.method/featureId/licence/role/stretch/how/corroboratedBy/basis`,
     `WorkFull.siteKind`, `office.place/placeEvidence`.
   - `HowWeKnow.tsx` under the mini-map on `/w/…`: "How we know where" lines (typed pins, counted
     once for a multi-site title; pin checks that kept coordinates off the map; roads the record
     names) and, for a purchase, "This is a purchase; it has no building site. Bought by X, whose
     office is in Y."
   - The tiles' works layers carry `bs` (`WORK_PROPS.basis`: typed | matched | agent | citizen |
     confirmed).
6. **Measurement tooling:**
   - `etl/build/test_locate_fixtures.sh`, run by `build.sh`, scores `typed_coords` on
     `typed_gps_labels.tsv` (stops the build under 99%) and `is_purchase` on the new
     `fixtures/purchase_labels.tsv` (300 hand-labelled current works; stops under 97%).
   - `etl/build/loc_gate_eval.sh <method> <test_set> <n_eval> <n_hit> "<note>" ['<json>']` records a
     measurement in `app.loc_gate_eval` and opens or closes the gate.
   - `test_rules.sql` has 30 new cases (Bangla digits, N/E, invalid DMS, swapped, out of box,
     chainage, road-ID forms, purchases); 234 rule cases pass.
7. **Checks** (`reconcile.ts`, step `locationEngine`, 10 checks): columns present, every method row
   has licence and how, no row of a closed gate, no coordinate-shaped number in `how` (with a
   self-test), every `gps_text` row a P1 point, cited prefix = listed upazila, cited lines within
   2 km, no office place drawn, `site_kind` present.
8. **Also fixed (`40_work_place.sql`):** two P6 rows of one record were picked by chance. "Place
   only in a road's name" now wins, so the office-district fallback is no longer random; 23 works
   had flipped between builds.
9. **Speed (`50_work.sql`):** `offset 0` in the work CTE. `EXPLAIN VERBOSE` showed `etl.work_type`
   running at every reference (about six times a row); it now runs once, still in parallel workers.

### Measured (build of 10 Dec 2026; "current" = tender open or closed, or under way, not overdue, before planned completion)

- **Method 0:**
  - Fixture: 119/119 pairs exactly, both out-of-box titles refused. This opened the gate. The
    parser was written with the fixture's forms in view.
  - On `pub`, 71,528 pairs were read:
    - 56,219 the warehouse already had;
    - **6,052 new and kept**;
    - 7,407 far from the named place;
    - 1,381 outside every outline;
    - 335 outside Bangladesh;
    - 134 swapped.
  - Result: **5,571 P1 rows on 5,285 records = 2,460 works (80 current)**, and 481 rows that the
    pin checks turned into areas.
  - Works with a pin went from 29,184 to 31,575. 2,396 works got their first pin (53 current).
  - 5 works became coarser: new pairs showed their warehouse pin is a shared default.
  - The design expected ~150 current and ~6,500 works. The pairs are there, but plans and contracts
    of one work carry the same title.
  - No back-test against ground truth exists beyond the fixture: the coordinates are the record's
    own.
- **Method 1:**
  - 284,761 citations:
    - **4,194 drawable** (3,880 records, 1,161 roads);
    - 88,161 not in the map;
    - 60,913 with an unknown prefix;
    - 2,243 whose prefix contradicts the named upazila.
  - The prefix agrees with the named upazila on 97.7% of citations.
  - **Hand reading failed.** Of the first 50 drawable citations, 16 have a road name in the LGED
    map; only 4 of those name the road the title names (recorded 4/14). **The same holds for
    today's warehouse lines:** about 5 of 20 random named P2 lines name the title's road. The LGED
    segment table's codes do not reliably match the codes titles cite (renumbering?). That is a
    question for the warehouse programme and the owner. It also matters for L3's chainage stretches
    on these lines.
- **Method 2:**
  - Hand reading of 300 current works (`purchase_labels.tsv`): 125 purchase, 174 site, 1 unsure.
  - Untouched reads: rows 101-200 96/100 with the rule as it then was, rows 201-300 98/100 →
    **194/200 = 97.0%**, which opened the gate (Wilson lower bound 93.6%). The final rule gets
    297/299 on all.
  - 310,542 purchases of 1,264,615 works; **25,841 of 62,780 current (41%)**.
  - Office places for 15,403 offices:
    - from the address: 6,536;
    - from the name: 5,609;
    - the printed district: 3,028;
    - none: 230.
  - 40 offices were read by hand: all right, some only to the district.
- **Sharpening after the move to `etl.read_place()`:** the same picks for every record still read.
  The 275 records it no longer sharpens all have a new typed pin.
- **AI texts:** before the swap 3,931 of 4,699 records with texts had one for their current facts,
  after it 3,928. The 3 that went stale are tenders that closed between the two counts. **0 went
  stale from the place changes.** `FACT_SHEET_VERSION` was not bumped.
- **Build time under machine load ~45:**
  - step 30: 605 s (`bld.title_gps` about 90 s of it);
  - 35: 130 s;
  - 36: 70 s;
  - 50: 325-450 s;
  - places: 154 s (roads 69 s);
  - checks: 480 s.

### How to run / test

```
set -a; . ~/services/deshmap/deshmap.env; set +a
etl/build/build.sh                       # runs test_locate_fixtures.sh after test_rules.sql
etl/check/run.sh pub_next && etl/build/swap.sh
etl/build/test_locate_fixtures.sh        # fixtures alone (needs 00_rules.sql loaded)
etl/build/loc_gate_eval.sh road_cited hand_read_100 100 98 "…"   # records a measurement; opens the gate only on a pass
select status, count(*) from bld.title_gps group by 1;            # method 0's pairs and why
select status, count(*) from bld.road_cite_judged group by 1;     # method 1's citations
```

Checks run on this tree:
- `pnpm typecheck` clean.
- `pnpm test`: 87 files, 897 tests.
- `pnpm test:int`: 22 files, 122 tests.
- `pnpm build`: ok.
- `etl/check/run.sh pub_next`: 99/99.
- `pnpm test:data` on the swapped `pub`: 98 of 99. The random field-by-field sample found 5
  differences where 4 are allowed: warehouse rows changed since the 9 Dec copy (a package text, a
  council line, a tender's place). That step run alone again: 1 difference, ok.
- e2e on port 3251 (`e2e/work-page.spec.ts`, `work-corrections.spec.ts`, `ai-explanation.spec.ts`,
  phone and desktop): 42 passed, 2 skipped; `work-page.spec.ts` again after the last edits: 25
  passed, 1 skipped. This includes the new test "says how DeshMap knows where,
  and that a purchase has no building site" (C-288545 typed pin, C-2697261 purchase).
  **Run e2e with `DESHMAP_ORIGIN` unset**: the settings file sets the production origin, and the
  same-origin rule then refuses every form POST from 127.0.0.1:<port> with 403. 10 tests failed that
  way before.
- `pnpm lint`: no problem in main's files. Its 1,578 errors are all in
  `.claude/worktrees/wf_fc663603-…`, another session's worktree.

Phone screenshots of the Where section were taken and looked at: typed pin bn/en, purchase bn/en,
a four-site title.

### Deviations (all written in docs/LOCATE.md and docs/DATA.md)

- The text-agreement test for typed pairs (above), and the two pin-listing fixes.
- Swapped pairs are not used (the design accepted them pending the owner).
- `etl.read_place()` is set-based over `bld.rp_in`/`rp_out`, defined in `35_sharpen.sql` (it reads
  tables, so not in the pure `00_rules.sql`).
- `etl.is_purchase` takes the title too, and also calls a service (staff, guards, cleaning, hire)
  or consumables a purchase whatever they are for.
- Method 1 also reads lone 9-digit numbers starting 1-6 in road titles with a chainage, and checks a
  record with only a district or no place against its district or the office's. Its P4 from the
  prefix is only for records no finer than their district.
- Licence codes: `public_record`, `lged`.
- New status values in `bld.title_gps`; new evidence only as designed (`gps_text`, `road_cited`,
  `road_id_upazila`).
- Office `place_evidence` adds `office_name_text` and `office_district`.

### What is left

- **Owner / warehouse:** is the LGED road-code → line link right? It decides method 1 and today's P2
  lines. Swapped coordinates (decision 3). Office-only purchases in feeds (decision 4).
- `tenders.sql` (hourly) does not set `site_kind` for new tenders: null until the nightly.
- Not built from LOCATE's list for these methods:
  - the dotted ring / `bs` use in `src/lib/map/style.ts` (X/L2);
  - `MiniMap.tsx` captions by method;
  - `facts.ts` naming a matched institution;
  - `ocds/release.ts` `deliveryLocation.description`.
- docs/ARCHITECTURE.md's module map does not list `src/lib/loc/how.ts` / `HowWeKnow.tsx` yet (not my
  file to change).
- Deploy (stage 5) so the nightly runs this code.
