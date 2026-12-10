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

---

## Fixes after the independent check of L1 (10 Dec 2026, rebuilt and swapped 22:07 Dhaka)

One more commit on `main` (paths: `etl/**`, `docs/DATA.md`, `docs/LOCATE.md`, `src/lib/loc/how.ts` +
test, i18n `loc`, two e2e specs). `pub` was rebuilt with the full `etl/build/build.sh` under the
refresh lock (2,211 s), checked (`etl/check/run.sh pub_next`: **100 passed, 0 failed**; the field
sample 3 differences of 488) and swapped with `etl/build/swap.sh`. Gates re-measured in
`app.loc_gate_eval`: `typed_coords` eval 4 (121/121, on), `purchase` eval 5 (193/198, on),
`road_cited` unchanged (off). **The deploy warning above still holds and is now larger**: the 07:10
nightly runs the deployed code and will undo all of this (pins, lines, purchases) until this commit
is deployed.

### Per finding

1. **Major - broken decimals cut short into exact pins: fixed.** `etl.typed_coords` refuses a number
   followed by whitespace + 2 or more digits or by a second "." + digits (still read: a trailing
   ".00" after 4+ decimals, a next coordinate, a length such as "50 m"); the digits are never
   joined. Over all titles and descriptions it refuses 311 of 139,748 readings and adds none (70 of
   them read: each a broken number). Tests: 6 cases in `test_rules.sql`; fixture rows 101-113
   (`typed_gps_labels.tsv`, 11 broken titles labelled "no pair", 2 trailing ".00"); the shape test
   `location-fixtures.test.ts` knows 113 rows. All the check's examples (C-298132, C-127922,
   C-293641, C-138171, P-1999312, C-375503, P-1951374) are no longer pins (P4 at their upazila).
2. **Major - construction called "a purchase": fixed.** New `etl.site_work_words(nature, title)`:
   Bangla construction/repair/scheme words (নির্মাণ, সংস্কার, মেরামত, কাবিখা, কাবিটা, কাজের বিনিময়,
   রাস্তা, ভরাট, টাইলস, স্থাপন, ড্রেন, সেতু …) and "construction of" veto a purchase for any nature;
   for nature works also improvement / renovation / rehabilitation / drain / wall / wiring / road …
   unless the title is about vehicles, vessels, furniture, computers, staff or hire; read without
   the project a thing is bought under and without office names ("Road Division"). No nature (G-):
   a purchase only when the title says it buys (ক্রয়, সরবরাহ, সংগ্রহ, procure, supply). 18 new rule
   cases. G-db306671 (silo), G-2a42a033, the L- examples, C-241849 boat pass, C-2713466, C-86213,
   C-2723432, T-1371550, C-2707987 are all `site` now. Measured separately as asked: fixture rows
   401-440 (L-) 32/34 and 441-470 (G-) 18/18, labelled blind.
3. **Major - drawn LGED lines mostly another road: fixed on DeshMap's side (owner/warehouse question
   stays open).** `etl.road_name_agrees(road_name, text)`; `30_place.sql` draws a warehouse line
   only when LGED's name for it agrees with the record (two of its ends found in the text); else P4
   at the upazila with `road_name_differs` or `road_name_unchecked` (no name in the map), road code
   kept. The work page says "The source links this work to LGED road X, but LGED's road map gives
   that number to a road with another name, so no line is drawn." Precision of an agreement: 39 of
   40 agreeing rows read by hand are the titled road (the 1 is a known limit, kept as a case); of the
   check's first 40, all 10 agreeing rows were right and none of the 30 refused was the titled road.
   **Works drawn as a line: 55,562 → 8,860 (current 2,975 → 476).** Unnamed map roads are not drawn
   either: nothing shows their link is better. Reversible in one place (`bld.wl_road_name`) if the
   warehouse shows the link is right for some roads. The P2 sentence no longer says "the record
   names LGED road X" (about 0.4% of the warehouse's codes are not in the record's text).
4. **Minor - purchases: fixed.** C-2707987 (car parking) and T-1371550 are sites; a work with a
   P1/P2 place is always a site (`50_work.sql`), so P-595630 says nothing about a purchase; new
   check `purchases drawn as a pin or line` (0) replaces the vacuous `role='office'` check; new check
   `road lines whose LGED name is not the road the record names` (0). The gate was re-measured on
   rows untouched by the final rule only: rows 201-300 98/100 and rows 301-400 95/98 (100 current
   e-GP works drawn after the check, md5('dm-r2-20261210:purchase-fix:' || id), labelled before the
   rule ran on them) = 193/198 = 97.5% (Wilson low 94.2%).
5. **Minor - pins:** fixed the cheap part: `coarse_point` takes a pin with **either** coordinate at 2
   decimals (C-227204, C-944701 now P3; 869 pin rows: 377 both, 492 one; a typed "23.6100" goes the
   same way, the safe side). **Not changed:** the 2 km text test (typed pins in an upazila or
   district the text does not name) and shared exact coordinates (8.9% against the warehouse's
   7.9%): left for the owner / L2 as the check suggests.
6. **Minor - open items:**
   - hourly `tenders.sql` now sets `site_kind` for the works it adds (replayed in a rolled-back
     transaction on the live pub: T-1392524 re-added as `purchase`); this takes effect once deployed.
   - The Bangla purchase sentence reads "যে অফিস কিনেছে: {office}। অফিসটি {place}।", so an English
     office name stands after a colon (C-2697261 screenshot looked at).
   - **Not fixed (not my paths):** deploy; MiniMap captions by method, the `bs` dotted ring,
     `facts.ts`, `ocds/release.ts`; docs/ARCHITECTURE.md rows for `src/lib/loc/how.ts` /
     `HowWeKnow.tsx`; the 4 unit tests that fail with the settings file loaded (`auth.test.ts`,
     `http/index.test.ts` ×2, `cors.test.ts`; run `pnpm test` without it: 899 pass).

### Tests run

- `test_rules.sql` 265 cases pass (in `deshmap_test`, then in the build); `test_locate_fixtures.sh`
  (now `DM_DB=deshmap_test` scores rules in the test database without touching the live `etl`
  fingerprint): typed 121/121, purchase 442/449 overall, printed per group.
- `pnpm typecheck` clean; `pnpm test` 87 files, 899 tests; `pnpm test:int` 22 files, 122 tests;
  eslint clean on every changed file.
- E2E on 3251 (`DESHMAP_ORIGIN` unset): work-page, work-corrections, ai-explanation, map-tiles,
  map-taps, feed, place-page: 102 passed, 8 skipped, 2 failed, then fixed: place-page's "not ranked"
  test used Keroa union, which since L1 has a typed pin with a value (C-120543); it now uses Sonapur
  (2 passed). New e2e: P-277703 has no line and says why; G-db306671 has no purchase sentence;
  C-298132 is no pin. work-page rerun after the wording change: 27 passed, 1 skipped.
- Phone screenshots looked at: P-277703 (bn, en), C-402609 (kept line, en), C-2697261 (bn purchase
  line), P-595630, G-db306671, C-298132.
- Dev server on 3251 stopped; 3220/3221 untouched. Scratch schema `l1fix` dropped; `etl` and the
  `dm_norm` functions removed from `deshmap_test` again (the extensions pg_trgm, fuzzystrmatch,
  unaccent are present there and were left).

### Still open for the owner / warehouse

- Is the LGED code-to-line link right for any class of roads? Today only lines whose LGED name
  agrees are drawn (8,860 works). Method 1 stays off and, if opened, must pass the same name check.
- The typed-pin 2 km text test and shared typed coordinates (finding 5).
- Six warehouse pins whose record texts carry a broken number (the warehouse's reading).
- Swapped coordinates (decision 3), office-only purchases in feeds (decision 4).

---

## Fixes after the second independent check of L1 (11 Dec 2026, rebuilt and swapped 00:56 Dhaka)

One commit on `main` (paths: `etl/**`, `docs/DATA.md`, `docs/LOCATE.md`, `src/lib/loc/how.ts` + test,
i18n `loc` and `work`, `src/components/work/MiniMap.tsx` and its one prop on `src/app/w/[recordId]/page.tsx`,
one e2e test). `pub` rebuilt under the refresh lock (`build.sh`, then `--from 30` after a slow
statement was fixed, then `--from 40` because the build crossed midnight: see "Build"), checked
(`etl/check/run.sh pub_next`: **101 passed, 0 failed**; field sample 1 difference of 495) and swapped (`etl/build/swap.sh`). **Deploy before the
07:10 nightly**: it runs the deployed code and undoes this until the commit is deployed (not done:
outside this part).

### Per finding

1. **Major - typed pins 2-19 km from the one union their text names: fixed.**
   - `point_far_from_named_place` (`30_place.sql`, `bld.wl_point_flag`) now takes the one union the
     text names in the pin's district **or the office's**, for every pin. Before, a union of the
     office's district was never compared, so a pin across a district line was drawn. New rows
     against the previous build: 85 typed pairs and 151 warehouse pins. I read 30 of the
     warehouse's: the text names the union plainly and the pin lies 5-100 km off.
   - New `point_far_from_named_upazila` for pairs DeshMap reads itself: the text names no union but
     one upazila by name (`bld.pin_read.upazilas_named`, new column), the pair lies more than 2 km
     outside it and not within 2 km of another upazila the text names as a bare word. 4 rows:
     C-645593 / P-160051 (Harinakundu; pinned in Kaliganj) and C-583713 / P-153324 (Ashuganj; 9 km).
     The bare-word exception was added after the first try caught C-708896, whose pin is right
     (95 m from Bhitarband, Nageswari; its award page says "Chilmari Upazila").
   - All the finding's examples are now P3 at the named union (C-729351, C-747897 Pakutia; C-341619
     Digpait; C-676374 Urkirchar; C-754708 Kursa; C-268408 Badarpur) or P4 at the named upazila
     (C-645593 Harinakundu; it also keeps the warehouse's Jhenaidah Sadar row, the warehouse's
     misreading of "jhenaidah").
   - Not done: keeping the warehouse's `gps_outside_named_place` refusal for every pair. Of the 232
     drawn typed pins with that refusal and no union/upazila DeshMap reads, 25 read lie 28 m-2 km
     from the warehouse's upazila (outline noise); the refusal would drop good pins. Records with a
     drawn typed pin the warehouse refused: 1,656 → 1,575.
   - Work page: "they lie more than 2 km outside the upazila the record names" (bn/en).
   - Tests: reconcile checks "pins more than 2 km outside the union their text names" (now reads the
     office's district too) = 0 and new "typed-coordinate pins more than 2 km outside the upazila
     their text names" = 0; unit test in `how.test.ts`; e2e (C-645593, C-729351 not pins, say why).
   - Measured: typed P1 rows 5,465 → 5,378; works with a pin DeshMap read 2,403 → 2,358; works with
     any pin 31,281 → 31,168 (113 lost, none gained). Of the 45 works that lost a typed pin, 24 are
     under way (1 before its planned completion), 18 finished, 3 planned.
2. **Minor - "written to two decimal places only" untrue for "90.5300": fixed (wording).** The rule
   stays (safe side); the sentence is now "at least one of them stops at the second decimal place
   (as 90.53 or 90.5300 do), which is good only to about 1 km" / "অন্তত একটি স্থানাঙ্ক দশমিকের পর
   দ্বিতীয় ঘরেই শেষ (যেমন ৯০.৫৩ বা ৯০.৫৩০০), …". Unit test updated.
3. **Minor - method 1 had no road-name check; its yield was stale: fixed.** `36_locate.sql` gives
   `road_name_differs` / `road_name_unchecked` before `road_cited` (no row added, not even the
   prefix's P4); the reconcile check on LGED names covers `road_cited` lines too. The prefix test
   also accepts a prefix upazila the **title** names (not a district's name: the first try read
   "District: Pabna" as Pabna Sadar), so P-2875 (Matlab Uttar) passes. Build: 290 citations on 285
   records (77 roads) would be drawn, 60,107 name another road, 41,011 an unnamed one;
   `road_id_other_upazila` 2,574 → 1,212. 15 of the 290 read: 13 the titled road. Gate stays off;
   docs/LOCATE.md's stale 4,194 is corrected.
4. **Minor - a purchase's map said "Place not known": fixed.** `MiniMap` takes `purchase`
   (work.site_kind): with no area it says "No building site / A purchase is not drawn on the map"
   (কোনো নির্মাণস্থল নেই / কেনাকাটা মানচিত্রে আঁকা হয় না।); over an area "This purchase is listed under
   X" instead of "The exact site is not published. The work is somewhere in X". e2e on C-908901
   (bn, en).
5. **Minor - a numbered ferry repaired "at … ghat" called a site: fixed.** The jetty/ghat veto no
   longer applies when the title numbers the vessel ("ferry no", "vessel no", "launch no" …); a
   pontoon at a ghat stays a site (the ghat's landing stage). 3 cases in `test_rules.sql`. 947 works
   move to purchase (20 of 20 read: RHD ferry engine, deck and hull repairs); purchases 300,407 →
   301,354. Fixture 443/449 (only row 346 changed). Gate re-measured without row 346, which the fix
   was made on: rows 201-400, 193/197 (recorded in `app.loc_gate_eval` right after this commit; gate stays on). Not changed: road materials sent to a stack yard
   (T-1366283, T-1373613), debatable, for the owner.

### Build

- The first try spent 20 minutes in `bld.wl_point_flag` (PostgreSQL ran the costly namesake test
  before the distance on every pin with one named union). Cancelled; the far candidates are now
  materialized CTEs (`far_union`, `far_upazila`) and `bld.pin_hit (rid)`, `bld.wl_point_sub (kind,
  record_id, place_seq)` are indexed: the statement takes about 4 s. Step 30: 597 s.
- That build ended at 00:05 on 11 Dec; its feed stages were judged on 10 Dec, so the check "works
  past completion with no status shown as under way in the feed" failed (431, all due 10 Dec).
  Steps 40-90 were rebuilt and checked again on 11 Dec.

### Tests run

- `test_rules.sql`: 268 cases pass (in `deshmap_test` first, then in the build); `test_locate_fixtures.sh`:
  typed 121/121, purchase 443/449.
- `pnpm typecheck` clean; eslint clean on the changed files; `pnpm test` 87 files, 900 tests;
  `pnpm test:int` 22 files, 122 tests.
- E2E on 3251 (`DESHMAP_ORIGIN` unset, phone): work-page 15 passed (new test: C-645593 and C-729351
  are not pins and say why; C-908901's map says no building site, bn and en); place-page, feed,
  map-taps, map-tiles, work-corrections 35 passed, 5 skipped.
- Phone screenshots looked at (Where section): C-645593 (en; P4 Harinakundu, the upazila sentence),
  C-729351 (P3 Pakutia), C-685812 (the new two-decimal sentence), C-908901 (bn, en: "No building
  site"), C-2710813 (now a purchase, "This purchase is listed under Sylhet District"), C-708896
  (pin kept; its caption names Bhogdanga, the union the pin is in, because "Bhitorband" is not read
  as Bhitarband - a spelling gap of the text reading, not new).

### State and what is left

- Dev server on 3251 stopped; 3220 and 3221 untouched. `etl` and `dm_norm` removed from
  `deshmap_test` again.
- Deploy (outside this part) before 07:10.
- Open for the owner / warehouse: the LGED code-to-line link; stack-yard road materials (purchase or
  site); shared typed coordinates; decisions 3 (swapped coordinates) and 4 (purchases in feeds).
- C-645593 keeps the warehouse's Jhenaidah Sadar row beside Harinakundu: the warehouse reads
  "jhenaidah" as that upazila. A warehouse question.
