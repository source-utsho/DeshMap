# 44 — L4-c: the agent readers' items (tier C) and the back-test table

Brief: `~/records/deshmap-round2/cards/l4-candidates.md`. Owner's go-ahead 16 Dec 2026. Branch
`l4-candidates` from main (6efc3c6). Spec: handoff 40 "Left" item 1 and "Hooks" item 1 (both marked done).
No gate switched on, no reader session, nothing written to `app.loc_answer`, no swap, no deploy.

## What was built

- **Step 36** (`36_locate.sql`, new section at the end of the `have_gz` block) turns method 3's
  tier C queries into `PayloadSchema` items (`task 'site'`): one record per work with no P1/P2 row,
  every part at tier A, B or C and at least one at C, a multi-site work whole or not at all.
  Payload: **places** = parsed unions (P3) and upazilas (P4) with `ancestors`; **candidates** = up to
  8 per part, one per cluster, best name first, the tier's best cluster always in, each with `s_name`,
  `type_match`, `inside_area`, `outside_union_m`, `between_m`, `same_place` (the cluster's other
  independent sources), `kind_in_union`, the cluster's names, source and year; **alikes** =
  BANBEIS/DGHS rows without a position; **gz_snapshot** = `etl.m3_item_version()` (`m3c-1`), a rules
  version to bump when the payload changes.
  The `create table` is step 37's statement, and the rows are hashed by `etl.loc_hash_candidates`.
- **Step 50** (it knows the stages) keeps current works' items plus any already answered, sets
  `work_id` to the anchor and `priority` = `etl.loc_priority(stage, rank by value)` (open < closed <
  under way, larger value first).
- **Back-test** (`LOC_EVAL=1`): `pub_next.loc_backtest` is the same shape plus `truth jsonb`.
  Works: L2's back-test queries (one typed P1 pin passing the pin checks, single part). The work's own
  `deshmap_pin` features and same-title pins are left out of candidates, names and `same_place`;
  `truth.m` = metres from the typed point to each candidate, in the database; places come from the
  text, never the pin. Priority is a fixed random order (md5), so `--limit N` is a random sample.
  Builds without `LOC_EVAL` carry `pub.loc_backtest` over and rehash it. Step 37 never reads it.
- **reconcile.ts** (`locationEngine`): besides "agent pins without two agreeing readers on the current
  hash", new checks (tightened in the fix round): the item count equals the count recomputed from step
  36's payload rows of current (or answered) works; every hash equals `md5(etl.loc_hash_basis(..))`;
  no payload holds a `truth`; after a `LOC_EVAL` build the back-test has every eval query (empty fails);
  every back-test item has a truth per candidate. Multi-site works: at most 5 parts (step 36).
- **Fix round (review):** `maskCoordinates` also masks a decimal after latitude / longitude / lat (lon /
  long / lng with 70-99), with or without colon or comma, and a number after "word," (3 back-test
  leaks: C-735861, C-378924, C-668759). `loc:export` on a back-test table (`truth` column) leaves out
  any item still showing `dd.ddd+` after masking. Re-rendered: 0 of 992 back-test items leak.
- Rules: `etl.m3_item_version`, `etl.loc_priority` (cases in `test_rules.sql`).

## feature_id stability across gz reloads

Stable: `osm:` + type + id, `banbeis:eiin`, `dghs:` facility id; `lged_edu:row_no` as long as the
HDX file is unchanged (a new file can renumber it).

**`deshmap_pin:anchor-seq` is not stable.** It changes when a work gains a record (a new anchor) or
its pins are renumbered. That is 313 of the 4,050 candidates in the current items (8%).

Safe, at the cost of extra reading: the item's hash changes, so old answers stop counting and the
item is asked again, and step 37 places only a feature that still exists. Residual: an id that stays
the same while its point is re-derived (a pin's record re-geocoded) keeps the hash, so an old agreeing
answer places on the new point; step 37's union / upazila check bounds the error. Later fix: a stable
pin key (the pinned record_id plus the point), which would also fold the point into the hash.

## Measured (full build 17 Dec 2026, 08:56–10:04, `LOC_EVAL=1`, 4,077 s; started after the nightly)

| | items | works | notes |
|---|---|---|---|
| step 36, all tier C | 4,391 | 4,216 records | 1.41 candidates per item |
| kept by step 50 (current works) | 2,879 | 2,746 | open 6, closed 21, under way 2,852 |
| — single site (`--task site`) | 2,661 | 2,661 | |
| — multi-site parts (`--task multi`) | 218 | 85 | at most 5 parts per work |
| back-test | 992 | 992 | nearest candidate ≤ 150 m: 283; > 1 km: 326 |

About 1.7 KB of payload per item; a 20-item file is 28–33 KB. `pnpm test:data -- --schema pub_next
--only locationEngine`: 23 passed (fix round). On a dry run against pub (5,403 items) every payload
passes `PayloadSchema`, `inputHash` equals the SQL hash, and all render. The gate needs ≥ 50 accepted
back-test items of 992; the truth is often not a candidate (326 over 1 km), so "none" is often right.

**Export dry run** (copies of both tables in `deshmap_test` schema `loc_l4c`; folders `loc-dry-l4c`,
`loc-dry-l4c-bt`): `--task site --limit 40 --per-file 20` gave 2 × (a, b) files of 20; `--task multi
--limit 10` gave 29 items; the back-test with `--limit 40` gave 2 × (a, b).

Read by eye: each line stands alone (title, description, location words, office, the phrase, the
known places with tiers, and per candidate its names, source and year, union/upazila, distances and
flags). Wording fault, not fixed: `from_named_union` says "the text names no union" when the phrase
names a union the parser could not find (`renderItem`); it should say the outline is not known.

## Cost estimate for the real reader batch (needs the owner's word)

One fresh session per 20-item file: ~20k tokens of base context, the reader sheet (~1.5k), the file
(~10–12k), 20 answer lines out (~4k), one import and perhaps one fix round: about **0.3–0.5 M tokens
per session**, mostly cache reads, ~5–8k output. Batch as in LOCATE.md, with the back-test capped:

| part | items | files | sessions (a + b) |
|---|---|---|---|
| site `--limit 200` | 200 | 10 | 20 |
| multi (all 85 works) | 218 | 11 | 22 |
| back-test `--limit 120` (random) | 120 | 6 | 12 |
| audits (5%, ≥ 30 for the gate) | ~30 | 2 | 2 |

Total ≈ **56 sessions, ~20–30 M tokens** (≈ 0.3–0.4 M output). Reading every current item (2,879)
would be ~290 sessions, ~120 M tokens: not before the gate's numbers are in.

## Left

- Not-unique queries (method 3's largest group) are not offered as items. Stretch items are L3's.
- The `from_named_union` "names no union" wording fault (not fixed) and the stable `deshmap_pin` key.
- `pnpm test:int` not run (no signature it uses changed). The build installed the new rules in `etl`
  on `deshmap` (hourly update paused until the deploy); `pub_next` holds this build, not swapped.
- Dry-run copies (`deshmap_test` schema `loc_l4c`, folders `loc-dry-l4c*`) dropped after the fix round.
