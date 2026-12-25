# 81 — Card LG1: LGED's urban schemes, the engineers' own drawings (method 11, gate closed)

Branch `lg1-lgcrrp-scheme` from `origin/main` at `33bc681`. The warehouse holds `public.lgcrrp_scheme`
since 25 Dec 2026 06:41 (7,945 schemes of LGED's urban programme, LGCRRP, frozen: the site closes on
31 Dec 2026). The review's fix round (PR #32) is in "Fix round" below and the numbers before it are
those after it; the failed first read and its rules are in "Round 3", the failed second read and its rules in "Round 4", with the numbers now. This card copies it into `src` and adds method 11, which draws, under the matching work,
each scheme drawing that passes the three-part check. **The gate `lgcrrp_scheme` stays closed**: no
row is drawn until a read of 200 pairs passes.

## What changed

- **Copy.** `etl/export/lgcrrp_scheme.sql`, `etl/load/lgcrrp_scheme.sql`, a line in
  `etl/lib/objects.tsv`. Columns: docs/DATA.md §2 (left out: the site's status codes, the text forms of
  amount and length, the first-vertex and box columns, bookkeeping). The GeoJSON becomes `line_geom`
  (MultiLineString) and `marker_geom` (MultiPoint) after the copy; index on the package name in
  capitals without spaces. Copied every night (one plain COPY of 7,945 rows, about 5 MB gzipped).
- **Rules** (`etl/build/00_rules.sql`, cases in `etl/build/test_rules.sql`, 63 of them):
  `etl.lgcrrp_key` (package number → prefix, town, year, kind, number, suffix),
  `etl.lgcrrp_prefix_ok`, `etl.lgcrrp_length_ok`, `etl.lgcrrp_verdict`, `etl.lgcrrp_photo_tier`,
  `etl.lgcrrp_district_key` / `etl.lgcrrp_district_agrees`, `etl.lgcrrp_marker_not_site`,
  `etl.lgcrrp_name_shown`. `etl.lgcrrp_key` was compared with the hand-over's Python parser on every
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

Also refused after the three parts: the site's district for the scheme not agreeing with the
upazila's (`lgcrrp_district_differs`, none today), a work whose records match two copied packages
(`lgcrrp_records_differ`, none today), a purchase (`purchase`, as 37_rhd: 23 drawings of 20 works,
15 street-light extensions typed as goods, 4 bus-terminal works typed as vehicles, 1 Covid-19 equipment purchase), a
marker-only scheme with several markers (`lgcrrp_several_markers`: 87 drawings; a P1 pin is one
point), a lone marker for an item that is not a site (`lgcrrp_marker_not_site`: 28 drawings, 14 of
tier A, listed under "Fix round"), a lone marker within 30 m of a place's centre (`point_on_place_centre`, rule 3: none today), a "line" of repeated points with no length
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
| Drawings passing the three parts | 6,417 | 6,305 |
| Works with a passing drawing | 2,472 | 2,435 |
| … not drawn today | 2,465 | 2,434 at step 37 (1 has a compound pin; the hand-over's 6 method-9 lines are not drawn yet at step 37) |
| Passing, tier A / B / C / D | 4,885 / 775 / 478 / 279 | 4,802 / 767 / 465 / 271 |
| **Would draw with the gate open (tier A, after the rules above)** | | **4,714 drawings (4,473 lines P2, 241 lone markers P1) in 1,997 works, 1,995 of them with no pin or line in today's pub** |
| Passing but not drawn by default: tier B / C / D | | 730 / 454 / 267 drawings |

Refusals among the 7,244 (all tiers): outside the upazila 458, no upazila 234, not ticked correct 124,
length differs 121, several markers 87, marker not a site 28, purchase 23, outside Bangladesh's box 2,
already drawn 1, a line of repeated points with no length 1 (`lgcrrp_line_empty`, scheme 118, tier A),
district differs 0, records differ 0.

**Every difference, pair by pair against `pair_verdicts.tsv`** (6,279 pass on both sides, 800 fail
on both):

| Cause | Pairs (works) | Tiers |
|---|---|---|
| Lost: the work's records name a Sadar upazila at step 37; step 40 later moves the work to the pourashava's own upazila (the "text never says Sadar" rule), which is the `pub.work.upazila_id` the hand-over tested | 137 (46) | A 105, B 10, C 11, D 11 |
| Lost: part of the line outside the upazila between the tested vertices (whole-line test since the fix round: scheme 2821, 271 m of 1,468 m outside a city corporation's boundary bend) | 1 (1) | A |
| Lost: a stated "150 Kilometer" (the warehouse makes it 150,000 m; the hand-over read 150 m) against a 151 m drawing | 1 (1) | C |
| Gained: a work whose records name two upazilas; the hand-over tested `pub.work.upazila_id` (the first by `same_key`), this step the one of the two that holds every point | 21 (9) | A 17, B 1, C 1, D 2 |
| Gained: stated lengths in Kilometer (2.83 km and the like) that the hand-over compared as metres | 6 (6) | A 5, B 1 |
| Tier only (both pass): distance method (spheroid against a flat projection) at 100 m and 500 m (3), and one scheme whose photo lies on a one-point line the warehouse dropped (0 m there, 112 m here) | 4 | A→C 1, C→A 2, C→D 1 |

6,417 − 139 + 27 = 6,305; works 2,472 − 46 + 9 = 2,435 (work 395851828317604 keeps other passing
drawings); tier A 4,885 − 106 + 22 − 1 + 2 = 4,802.

## The gate's read (not run, nothing recorded)

`etl/build/lgcrrp_sample.sql` (variables `b`, `pn`, `gzs`, `n` = 200, `seed` =
`lg1-lgcrrp-read-20261225`): the would-draw pairs (status `lgcrrp_scheme`, a tier the threshold
names) ordered by `md5(seed:anchor_record_id:scheme_id)` (the anchor record is stable, a build's work
id is not), first `n`, kept as `:b.lgcrrp_sample`. Columns: work title, office, value, the record's
package number, the upazila tested; scheme name, town, district, package number as the site gives
it, sector, sub-sector, work type, line or marker, stated and drawn metres and their ratio; the three
checks; photo positions, nearest and farthest metres, tier; match tier; the package's scheme count
and how many this work would draw; the nearest LGED road (500 m), gazetteer place of any kind
(1 km) and village or settlement (3 km), by name and metres, and the union or pourashava holding
the drawing's first point, by name; empty `reader_answer`, `reader_note`. No coordinate. DeshMap
holds no OpenStreetMap road lines (gz has OSM points, outlines, crossings and waterways only), so
the road column is LGED's.

Bar: ≥ 95% and Wilson lower bound ≥ 92%, unclear counted as no. With 200 read the Wilson bound is the
binding part: **192 of 200** (0.96, lower bound 0.923); 191 gives 0.917 and fails. Record:
`etl/build/loc_gate_eval.sh lgcrrp_scheme hand_read_200 200 <hits> "<note>" '{"seed":"…","sample":"bld.lgcrrp_sample"}'`
after the migration is applied and a build with the copy has run.

**The insert, exercised with the gate forced on in a private copy of the step** (live gate untouched,
rows only in `lg1_out.record_place`, since dropped), after the fix round: 12,195 rows for 4,494
records, 4,714 (work, scheme) pairs = the would-draw count; P1 all POINT, P2 all MULTILINESTRING,
licence `lgcrrp-mis` on every row; **every row inside the place it is listed under** (0 of 12,195
not covered); **0 rows whose `how::text` matches the nightly check's `\d{2}\.\d{4,}`** (the proof
query of fix item 1); `parts` and `parts_drawn` on every row, 4,631 rows
with fewer drawn than listed.

**Left for the read:** `lg1_out.lgcrrp_sample` in the `deshmap` database, 200 rows from the fix
round's dry run (192 lines, 8 markers, all tier A), plain table, no geometry. Same seed as before: 199
of the 200 pairs are the earlier sample's; pair 3 (scheme 401, a marker now `lgcrrp_marker_not_site`)
left and the next pair in seed order came in. 109 have an LGED road within 500 m, 200 a named place
within 1 km, 190 a village within 3 km, 185 a union or pourashava by name; 77 belong to a package
with schemes not drawn for the work. Everything else of `lg1_out` and all of
`lg1_src` were dropped.

## Tests

- `pnpm typecheck && pnpm lint && pnpm test` pass (see the PR).
- The 63 `test_rules.sql` cases of method 11 were run against the new rules in `pg_temp` on `deshmap` (all
  pass); the whole `test_rules.sql` needs a built database and was not run (it runs in the next build).
- Not run: `pnpm test:int` (no integration test touches this step), a build, the nightly checks.

## Open

- **Reconcile checks to add** (`etl/check/reconcile.ts` was being restructured by another builder):
  copy count "LGCRRP copy: rows of src.lgcrrp_scheme" against `public.lgcrrp_scheme` (no filter);
  no `lgcrrp_scheme` row while the gate is closed; drawn rows = the step's would-draw count
  (`bld.lgcrrp_judged` status `lgcrrp_scheme`, tier in the threshold) per record; every row P2 with a
  MultiLineString or P1 with a Point, licence `lgcrrp-mis`, `feature_id` `lgcrrp:<scheme_id>`; every
  row's drawing covered by the place it is listed under; no `how::text` matching `\d{2}\.\d{4,}` (the
  existing check covers it); no row in a work
  that had a P1/P2 from steps 30-37; one work_place row per work and scheme.
- **`etl/build/from.sh`** (PR #31, step dependencies) is not on main: when it lands, step
  37_lgcrrp reads `src.lgcrrp_scheme`, `pub_next.record`, `pub_next.place`, `bld.record_place`,
  `bld.place_up`, `bld.place_centre` (steps 20 and 30) and must run before 40.
- **The 46 Sadar works** (137 drawings): step 40 corrects "Sadar" readings after step 37. Stays
  strict; a separate card should run step 40's Sadar correction (`named_upazila_not_sadar`,
  `office_thana`) before step 37.
- **Purchases** (20 works, mostly street lights along named roads): stay refused, as 37_rhd refuses
  them; the real fix is the work-type classifier (`etl.work_type` / `etl.is_purchase` typing a
  street-light extension as goods), a separate card.
- **Tiers B, C, D**: 741 / 456 / 268 passing drawings not drawn by default; each needs its own read
  before a migration adds it to `threshold.tiers`.
- **Cancelled works**: 6 would-draw works are cancelled (`pub.work.stage`): 168298844049564
  (Jhikargacha W-06, 2 drawings), 1019586778505051, 2092922022442701, 2676252935486700,
  3334652404951586 (Palashbari 2022-23 W-01 to W-04), 1266449657806107 (Khulna W-19). No other
  location step checks the stage (30_place, 37_compound, 37_rhd, 52 draw cancelled works too: 268
  cancelled works have a location-engine P1/P2 in today's pub), so this step follows them and
  draws them; a site-wide rule would be its own card.
- **Duplicate works**: 93 packages are drawn under 2 works and 1 under 3 (a plan-only work beside
  the tender/contract work of the same package; the joiner did not merge them). Each work gets the
  drawing; the joiner's card, not this one.
- **P2 wording**: the P2 label reads "Road known" (`place.precision.level.2`, bn and en) and the
  basis line "Exact place — coordinates in the record" (`loc.basis.typed`), but 1,199 of the 4,473
  would-draw lines are drains (and 74 road-and-drain, 39 footpaths, 18 street lights). Site-wide
  wording not changed here; a follow-up card for a line-kind label.
- **Rohanpur**: 2 would-draw works whose P3 reading is the union Rohanpur (`text_union`), not the
  pourashava, and whose drawings are not in that union (they pass on Gomastapur upazila):
  2748442559050651, 3240344736638701.
- **Tested upazila differs from `pub.work.upazila_id`** (5 would-draw works; the drawing lies in the
  pourashava's own upazila, which one of the work's records names): 184859438973820 (Kasba, work
  upazila Akhaura), 429616975286629 (Lalmonirhat Sadar / Patgram), 1307951294326292 and
  1677356880720741 (Nangalkot / Laksam), 4061930166516279 (Magura Sadar / Mohammadpur).
- **A missing warehouse table stops the copy.** The copy has no "optional object" mark:
  `export_object` (etl/lib/common.sh) tries three times, then `etl/refresh.sh` stops with
  `export lgcrrp_scheme failed; src is unchanged` and the whole nightly copy, and so the refresh,
  stops (src and pub keep the last good copy). `public.lgcrrp_scheme` is frozen; if it ever went, remove its line from `etl/lib/objects.tsv` (the step then skips
  itself: "src.lgcrrp_scheme is not copied yet"). Making an object optional needs an edit of
  `refresh.sh`, outside this card.
- The `how` copy date is the constant `2026-12-25` written by the step (the warehouse's load date is
  not copied).

## Fix round (review of PR #32, 25 Dec 2026)

1. **Coordinate-shaped names** (must-fix): `etl.lgcrrp_name_shown` leaves `scheme_name` out of `how`
   when it matches `\d{2}\.\d{4,}` (225 would-draw drawings of 149 works: chainages that lost their
   dash) or holds "[removed]" (9 drawings, 6 works); the line falls back to the "NoName" form. Proof
   (gate forced on, private): 0 of 12,195 rows with `how::text ~ '\d{2}\.\d{4,}'`. The nightly
   check is untouched.
2. **Parts not drawn**: `how.parts` (the schemes the package lists, with or without a drawing) and
   `how.parts_drawn` (this work's would-draw schemes); the sentence "This package has {n} parts in
   the programme's list; {m} are drawn here." (`loc.how.lgcrrp.parts`) only when m < n: 644 works,
   1,050 schemes not drawn.
3. **Whole drawing inside**: `st_covers(upazila, line)` and `st_covers(upazila, markers)` in place of
   the first/middle/last vertices (`etl.lgcrrp_test_points` removed). Refuses exactly scheme 2821
   (work 395851828317604). The "it lies inside {place}" sentence now names the row's own place (the
   upazila for a line, the union or pourashava for a point), which holds the whole drawing.
4. **Twin town names**: `etl.lgcrrp_district_agrees(district_name, district of the upazila tested)`
   after BBS spellings (`etl.lgcrrp_district_key`); refuses 0 today. Checked: the 11 twin-town
   (town, district) groups among passing pairs all agree (e.g. "Sherpur Paurashava (Bogura)" on
   Bogura, "Faridpur Paurashava (Pabna)" on Pabna); 1,025 passing pairs agree only after spelling.
   Trap noted in docs/SOURCE.md.
5. **Markers that are not a site** (`etl.lgcrrp_marker_not_site`, marker-only schemes that pass the
   three parts), refused as `lgcrrp_marker_not_site`, 28 drawings (14 tier A):
   E&S Safeguard sector 17 (5 A) + 2 named signboard/site facilities (2 A); Water Supply / E&S
   Safeguard sub-sector 1 (1 A); Market / E&S Safeguard 1 (0 A); Mechanical works associated with
   subproject 4 (4 A); Electrical works associated with subproject 2 (1 A); a Protective Work named
   a signboard 1 (1 A).
6. **Wording**: a photo under 10 m is "taken on it" (`loc.how.lgcrrp.photoOn`; 2,855 tier-A
   would-draw drawings under 10 m); "the {stated} m the scheme states"; Bangla photoNear "…একটি
   ছবির অবস্থান এখান থেকে {m} মিটারের মধ্যে।"; LOCATE.md "closes on 31 Dec 2026"; the upazila
   tested may be the office's own (`office_upazila`: 114 of the would-draw works).
7. **Copy**: no optional-object mark exists; see "Open".

Would draw after the round (gate open, tier A): **4,714 drawings (4,473 lines, 241 lone markers) in
1,997 works** (was 4,729 in 1,998: −1 scheme 2821, −14 markers not a site).

## Round 3: the first read failed (25 Dec 2026)

**188 of 200, failed** (seed `lg1-lgcrrp-read-20261225`, two blind agent readers, a pair right only
when both say right; the bar is 192). Nothing recorded; the gate stays closed; `bld.lgcrrp_sample`
(here `lg1_out.lgcrrp_sample`) is kept as the failed read's record. The twelve not-right pairs, by
pair number and cause, and what catches each now:

| pair | cause (readers) | now |
|---|---|---|
| 3 | three pipe drains in two wards under one 230 m drawing | **not caught**: every part has a photo within 100 m (78, 72, 49 m) |
| 9 | a lone marker for the town's markets ("… Pourashava Markets") | `lgcrrp_marker_not_site` (rule c, a plural item) |
| 15 | pipe line "at different place", name states 4,600 m, drawn 2,828 m | `lgcrrp_name_length_differs` (rule a; rule d too) |
| 34 | the scheme is not in the work's complete title | `lgcrrp_not_in_title` (rule e) |
| 51 | tree plantation drawn as a 977 m road-side line, no length stated | **not caught** (a singleton) |
| 60 | water meters in "(19) no ward … (as per site List)" as one marker; stated 760 under unit Kilometer | `lgcrrp_marker_not_site` (rule c) |
| 79 | three short lanes, parts 91 m, stated 71, drawn 81 | **not caught**: one ward, one cluster, the name's 71 m agrees |
| 83 | name 640 + 75 m, drawn 347 m | `lgcrrp_name_length_differs` |
| 86 | name 92 + 45 m, drawn 45 m | `lgcrrp_name_length_differs` |
| 115 | one scheme bundling lanes in five wards, parts 772 m apart | `lgcrrp_scattered_parts` (rule d) |
| 139 | name 300 m, drawn 400 m | `lgcrrp_name_length_differs` |
| 198 | toilet marker in the next union, 215 m outside the town polygon | **not caught** (a singleton; see rule f) |

8 of 12 caught. **The price on the 188 right pairs: 5** — 89 (rule c: two items in wards 3 and 9),
17 and 138 (rule d, ward trigger: two wards, a photo not by each piece), 92 and 152 (rule d, gap
trigger: parts 323 m and 337 m apart, a photo not by each). If the first sample stands for the
whole, the 183 kept would hold 4 not-right: about 97.8%.

**The rules** (docs/LOCATE.md method 11, part 7; all fail closed, each a named function with rule
cases in `etl/build/test_rules.sql`, 66 new cases, 129 lgcrrp cases in all):

- a. `lgcrrp_name_length_differs`: 4,473 would-draw lines; 3,295 names state a readable length;
  3,094 agree; **201 refused**. Hand checks of 30 seeded parses: seed `lg1-r3-parse` 3 parse errors
  ("Ch 00137m Link 90m" read 137, "ch0.00m to 108.0m …" read 90 of 258, a last chainage that is
  the sum counted again: 3,700 of 1,850), all fixed; seed `lg1-r3-parse2` 1 (a road and a drain
  each with a length, 452 + 355 against a drain drawn 353: now not read), fixed; seed
  `lg1-r3-parse3` **1 of 30** left: "Medical College Road to Circular Road … Chorta Boro Pokor Par
  Road … (Ch.00340m)" gives one of two roads a length, read 340 against 1,231 drawn: a lost
  drawing, never a wrong one. Not read on purpose: chainages not from zero, a total that does not
  restate the chainages, a road and a drain with two lengths.
- b. `lgcrrp_marker_count_unit`: units among would-draw pairs: Meter 4,079 lines and 76 markers,
  none 20 and 142, Kilometer 3 and 3 (all copied schemes: Meter 7,391, none 531, Kilometer 23).
  **0 refused**: no count unit is used; pair 60's count sits under "Kilometer" and rule c catches it.
- c. `lgcrrp_marker_not_site` extended: **20 more** refused (34 tier-A in all): "all wards / N nos
  ward / ward a to b" 11, two or more wards 3, "as per (site) list" 2, "different / various
  places" 2, a plural item with no site word 2.
- d. `lgcrrp_scattered_parts`: parts over 300 m apart 152 lines (147 refused); names with two or
  more wards 201 (31 refused by that alone); **178 flagged, 161 first refused**.
- e. `lgcrrp_not_in_title`: names with three or more distinctive words by the share found (fifths,
  lowest first): 43, 31, 58, 289, 3,785; 508 names have fewer than three; 4,200 works have a
  complete text, 514 not. **10 flagged, 9 first refused.** The first 20 seeded (`lg1-r3-title`)
  showed 8 wrong refusals: a complete text that only counts its items ("14 Nos RCC road", "07 Nos
  Upgrading …", Betagi W-03 and Cumilla W-10, 7) and e-GP's glued or hyphenated words
  ("FathapurMosjid", "By-pass", "Dist- Mymensingh", 2, one also among the first): both fixed
  (`etl.lgcrrp_text_lists_items`, words found in the text with marks taken out). What it flags
  now (12 pairs at any status, fewer than 20, all shown, seed `lg1-r3-title2`): 10 look truly
  absent (another scheme of the same programme: Madhabpur's drain on a Kabirhat package,
  Palashbari's two packages crossed, Rupsha Bazar against Munshipara lanes three times, Mirpur
  W07 against Kakramari W-08, Mubarakdi against Matlab's (a)–(c), Lalmonirhat's Kalabari drain
  against two other wards' items, Chauddagram's item (3) against another item (3)); 2 are a
  bundle's generic items (a signboard, E&S safeguard) that rule c refuses first. Pair 34 is
  refused.
- f. *not built*. Would-draw lone markers against their town's own pourashava or city polygon
  (the tested upazila's pourashava whose name is within three letters of the town): inside 159,
  1–100 m out 10, 100–500 m 13, 500 m–1 km 6, 1–3 km 8, over 3 km 1, no polygon 22, name differs 2.
  Lines: inside 3,145, out 676. No clean cut: pair 198 is 215 m out, among 23 markers 1–500 m out,
  and right pairs (lines) lie 1.1 to 19.8 km outside their polygon (pairs 142, 45, 85, 48, 18, 96,
  88, 52): the pourashava polygons are older or narrower than the towns. A rule "a lone marker
  more than 1 km outside" would refuse 9 markers and none of the 12; I propose not building one
  until the polygons are checked. The sample shows the distance (`outside_town_m`).

**Would draw now** (gate open, tier A, private dry run): **4,323 drawings (4,102 lines, 221 lone
markers) in 1,889 works** (was 4,714 in 1,997: −201 name length, −161 scattered parts, −20 markers
with no single place, −9 not in the title).

**The second read**: `lg1_out.lgcrrp_sample2` (production: `bld.lgcrrp_sample2`), seed
`lg1-lgcrrp-read2-20261225`, 200 pairs of the new would-draw set, none of the first sample's
(anchor record, scheme) pairs (`-v exclude=…`), with `length_unit`, `name_m`, `n_line_parts`,
`max_part_gap_m`, `photo_per_part_ok`, `title_agreement`, `title_complete` and `outside_town_m`
(the farthest point's metres outside; 0 inside; empty when no polygon of the town's name). 192
lines and 8 markers; 140 names state a length; 181 complete texts; 55 reach outside their polygon.
No scheme list beyond what is there: the sample is in the private database only.

## Round 4: the second read failed (25 Dec 2026)

**190 of 200, failed** (seed `lg1-lgcrrp-read2-20261225`, two new blind agent readers, a fresh
sample out of the first; Wilson lower bound about 0.911, the bar is 192). No pair was called wrong
by either reader; 10 were unclear. Nothing recorded; the gate stays closed; `lgcrrp_sample2` is kept
as the read's record. (A correction to round 3: sample 2 was drawn from the would-draw set as it
stood before the last two round-3 fixes (the word match on squeezed text and the road-and-drain
rule): 4,277 drawings, all of them still in round 3's final 4,323.)

| pair | cause (readers) | now |
|---|---|---|
| 8 | name "Ch. 250420m" is a 170 m section, drawn 425 m | `lgcrrp_name_length_differs` (a2) |
| 22 | nearby names are another item's (Char Kumira, item 2, 120 m) | **not caught** (sibling; rule i not built) |
| 26 | roads A (ward 3, 325 m) and B (ward 6, 120 m) drawn as one 445 m line | `lgcrrp_pieces_not_drawn` (g) |
| 29 | lanes (a), (b), (c), 343 m, drawn as one 284 m piece | `lgcrrp_pieces_not_drawn` |
| 30 | a 12 m line for "yard and road in front of Fish Market and Kitchen Market" | `lgcrrp_pieces_not_drawn` |
| 101 | the work's title gives Ch 0+00-1+550 m, drawn 548 m | `lgcrrp_title_length_differs` (h) |
| 169 | the name mixes title items 2 and 6 | **not caught** (allowed) |
| 175 | in front of the press club 100 m + the food godown 80 m, one 145 m line | `lgcrrp_pieces_not_drawn` |
| 182 | three house-to-house lanes, 320 m, one 280 m piece | `lgcrrp_pieces_not_drawn` |
| 196 | nearby names are item 4's (Meher) | **not caught** (sibling) |

7 of 10 caught. Of read 1's twelve, 9 are caught now (79, three short lanes, by rule g as well).

**The price.** Read 2, 8 of the 190 right pairs: 2, 19, 35, 72, 79, 135, 156 (g) and 186 (h: the
title says 217.6 m for both its road and drain items, the name 172.5 m, drawn 171 m). Read 1, 14 of
the 188 right pairs: 89 (c), 17, 92, 138, 152 (d), and 1, 36, 42, 77, 145, 160, 192, 196, 200 (g).
Rule g's price is lanes, parts and lettered items drawn as one connected line (1, 42, 160, 196,
200, 19, 35, 72), two stretches of one route ("A to B to C": 77, 192, 2), and two chainages from
zero with "via" (36, 135). If the samples stand for the whole: read 1 would keep 174 right and 3
not-right (98.3%), read 2 182 and 3 (98.4%).

**The rules** (docs/LOCATE.md method 11, part 7; rule cases in `etl/build/test_rules.sql`, 61 new,
190 lgcrrp cases in all). Tier-A counts, flagged at any order among pairs past rules 1–4, and as the
first refusal:

- a2. Sections and the three misreads (in `etl.lgcrrp_name_m`; `etl.lgcrrp_read_section`): a
  section not from zero is end − start where the dash-less run splits one way only (a start of two
  digits or more, an end of as many digits or more, not beginning with 0, past the start; at a space
  or an "m" only that split), "Ch 10.00 to 50.00", "Ch550Ch700". The misreads, each general: pair
  38 (read 330 of 360) "Branch 0.0060.0, 0.0030.00" — "Branch" was being split into "Bran ch", and a
  chainage after a comma was lost: the glued-"ch" split now applies only after a number or the words
  link, road, drain, lane, part, length; a comma continues the chainage list; "branch" is read as
  "link". Pair 117 (blank, "Ch 300m"): a lone chainage of three digits at most, with no position
  word, is 0 to 300. Pair 173 (blank, "Drain 90385.00m"): not fixed, no chainage word at all; it
  stays blank (no refusal). Not read: four digits ("Ch.2090" may be 20–90, "Ch. 4964m"), a plain
  chainage beside others ("Xdrain Ch.100m … road Ch 0-2025"). Rule a now: 4,474 lines, 3,495 with
  a readable length, **237 refused** (was 201).
- g. `lgcrrp_pieces_not_drawn`: 295 would-draw lines have p ≥ 2; 49 survive (enough separate parts,
  a photo by each), 189 have too few parts, 57 lack a photo by a part; **246 first refused**;
  markers with p ≥ 2: 9 reach the rule, all refused (rule c, 5 more first refusals). Hand check
  of 40 seeded piece counts (seed `lg1-r4-pieces`): of 20 with p = 1, **0 errors** (no bundle called
  one piece, the bad direction); of 20 with p ≥ 2, **3 errors**, all the safe way (one piece
  counted as two: "… by BC and RCC" read as two places, "to North Direction … From to …" two
  stretches of one road, and a road and drain with "L160.00m" each, which is now one piece). A
  joined "(a) Connecting … (b) Connecting …" counts as two by its item marks: kept, conservative.
- h. `lgcrrp_title_length_differs`: 2,090 would-draw lines have an unambiguous title item with a
  length; **120 flagged, 54 first refused**. Pair 101 is refused. Fixes found on the right pairs
  before it was settled, each general: "a. … b. …" items, "Ch:- 00+00", "+ 0.00m to +55.00m",
  "430.0m+330.0m" not read, a figure or chainage left over (the item is not read), a link without
  its own length, two words' margin over every other item, schemes of one piece only.
- i. **Not built.** Would-draw pairs of packages with two schemes or more: 3,522; nearby names (the
  nearest gazetteer place within 1 km, village within 3 km, the union or pourashava) match the
  scheme's own words for 1,029 and another scheme's for 368; flagged (another's and none of its
  own) 248. Of 20 seeded flags (seed `lg1-r4-sib`), **3 look like real sibling confusion** (Tebaria,
  Dhopadi, Shinga/Singga school); the rest hit generic words (jame, primary, govt, centre,
  paura, mohammad), the town's own name in another spelling, or a sibling on the same road (a drain
  on "the same road", a drain beside the road item). Below the bar of 15; 22 and 196 are not even
  flagged (22's nearby names also match its own words; 196's match no sibling word as copied). It
  would also have flagged 15 right pairs of the two samples (read 1: 37, 73, 94, 136, 177, 183; read 2: 74, 120, 121, 134, 136, 165, 187, 197, 198).
- Pair 74's title agreement 0: the round-3 squeezed-text match had already fixed it (1 of 1 now);
  sample 2 was built just before that fix.

**Would draw now** (gate open, tier A, private dry run): **3,983 drawings (3,767 lines, 216 lone
markers) in 1,790 works** (round 3: 4,323 in 1,889; first refusals now: pieces 246, name length
237 (was 201), title length 54, markers of two pieces 5, scattered parts 160 (was 161)).

**The third read**: `lg1_out.lgcrrp_sample3` (production: `bld.lgcrrp_sample3`), seed
`lg1-lgcrrp-read3-20261225`, 200 pairs of the new would-draw set, none of samples 1 and 2, with
sample 2's columns plus `name_pieces`, `n_sep_parts`, `photo_per_sep_ok` and `title_item_m`: 188
lines and 12 markers; 151 names state a length; 3 of p ≥ 2; 90 with a title item length; 43 reach
outside their town's polygon. Samples 1 and 2 are unchanged.
