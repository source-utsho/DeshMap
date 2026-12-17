# 44 — L4-c: the agent readers' items (tier C) and the back-test table

Brief: `~/records/deshmap-round2/cards/l4-candidates.md`. Owner's go-ahead 16 Dec 2026. Branch
`l4-candidates` from main (6efc3c6). Spec: handoff 40 "Left" item 1 and "Hooks" item 1 (both marked done).
No gate switched on, no reader session, nothing written to `app.loc_answer`, no swap, no deploy.

## What was built

- **Step 36** (`36_locate.sql`, new section at the end of the `have_gz` block) turns method 3's
  tier C queries into `PayloadSchema` items (`task 'site'`). Which queries qualify:
  - one record per work, and the work has no P1/P2 row;
  - every part is at tier A, B or C, and at least one part is at C;
  - a multi-site work goes in whole or not at all.

  Payload:
  - **places:** the parsed unions (P3) and upazilas (P4), each with `ancestors`;
  - **candidates:** up to 8 per part, one per cluster, best name first, and the tier's best cluster
    is always in. Each carries `s_name`, `type_match`, `inside_area`, `outside_union_m`, `between_m`,
    `same_place` (other independent sources of the cluster), `kind_in_union`, names of the cluster,
    source and year;
  - **alikes:** BANBEIS/DGHS rows without a position;
  - **gz_snapshot** = `etl.m3_item_version()` (`m3c-1`), a rules version to bump when the payload changes.

  The `create table` is step 37's statement, and the rows are hashed by `etl.loc_hash_candidates`.
- **Step 50** knows the stages. It keeps only current works' items, plus any item already answered.
  It sets `work_id` to the work's anchor and `priority` = `etl.loc_priority(stage, rank by value)`
  (tender open < closed < under way, larger value first).
- **Back-test** (`LOC_EVAL=1`): `pub_next.loc_backtest` is the same shape plus `truth jsonb`.
  - Its works are L2's back-test queries: one typed P1 pin that passes the pin checks, single part.
  - The work's own `deshmap_pin` features and same-title pins are left out of the candidates, the
    names and `same_place`.
  - `truth.m` = metres from the typed point to each candidate, computed in the database.
  - Places come from the text (P3/P4), never from the pin.
  - Priority is a fixed random order (md5), so `--limit N` is a random sample.
  - Later builds without `LOC_EVAL` carry `pub.loc_backtest` over and rehash it.
  - Step 37 never reads the table.
- **reconcile.ts** (`locationEngine`):
  - the existing check "agent pins without two agreeing readers on the current hash";
  - new: items are written when step 36 had any;
  - new: every item has a hash and a work;
  - new: every back-test item has a hash and a truth for each candidate.
- Rules: `etl.m3_item_version`, `etl.loc_priority` (cases in `test_rules.sql`).

## feature_id stability across gz reloads

These ids are stable:
- `osm:` + type + id;
- `banbeis:eiin`;
- `dghs:` facility id;
- `lged_edu:row_no`, as long as the HDX file is unchanged. A new file can renumber it.

**`deshmap_pin:anchor-seq` is not stable.** It changes when a work gains a record (a new anchor) or
its pins are renumbered. That is 313 of the 4,050 candidates in the current items (8%).

This is safe, but it costs extra reading:
- The item's hash changes, so the old answers stop counting and the item is asked again.
- Step 37 places only a feature that still exists.

A later fix is a stable pin key, such as the pinned record_id plus the point.

## Measured (full build 17 Dec 2026, 08:56–10:04, `LOC_EVAL=1`, 4,077 s; started after the nightly)

| | items | works | notes |
|---|---|---|---|
| step 36, all tier C | 4,391 | 4,216 records | 1.41 candidates per item |
| kept by step 50 (current works) | 2,879 | 2,746 | open 6, closed 21, under way 2,852 |
| — single site (`--task site`) | 2,661 | 2,661 | |
| — multi-site parts (`--task multi`) | 218 | 85 | at most 5 parts per work |
| back-test | 992 | 992 | nearest candidate ≤ 150 m: 283; > 1 km: 326 |

- About 1.7 KB of payload per item; a 20-item queue file is 28–33 KB.
- Checks: `pnpm test:data -- --schema pub_next --only locationEngine`: 21 passed, 0 failed.
- The TS and SQL sides agree. On a dry run against pub (5,403 items), every payload passes
  `PayloadSchema`, `inputHash` equals the SQL `input_hash`, and `renderItem` renders all of them.

The gate needs ≥ 50 accepted back-test items. 992 are available. The truth is often not among the
candidates (326 are over 1 km), so the right answer is "none" more often than for current works.

**Export dry run** (copies of both tables in `deshmap_test`, schema `loc_l4c`; folders
`loc-dry-l4c`, `loc-dry-l4c-bt`):
- `--task site --limit 40 --per-file 20` gave 2 × (a, b) files of 20;
- `--task multi --limit 10` gave 29 items;
- the back-test, `--limit 40`, gave 2 × (a, b).

Read by eye: each line stands alone (title, description, location words, office, the phrase, the
known places with tiers, and per candidate its names, source and year, union/upazila, distances and
flags). One wording fault: `from_named_union` says "the text names no union" when the phrase names a
union that the parser could not resolve to a polygon (`renderItem`, `src/lib/loc/item.ts`). It
should say the union's outline is not known. It is not changed here.

## Cost estimate for the real reader batch (needs the owner's word)

Each session is a fresh Claude Code session reading one 20-item file:
- input: about 20k tokens of base context, the reader sheet (~1.5k) and the file (~10–12k);
- output: 20 answer lines (~4k);
- one import, perhaps one fix round.

That comes to about **0.3–0.5 M tokens per session**, mostly cache reads, with ~5–8k output.

Batch as in LOCATE.md, with the back-test capped:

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
- The `from_named_union` wording above.
- The stable key for `deshmap_pin` features.
- `pnpm test:int` was not run: no TS signature changed.
- The build installed the new rules in `etl` on `deshmap`, which pauses the hourly update until the
  orchestrator deploys. `pub_next` holds this build; it was not swapped.
- The dry-run copies (`deshmap_test` schema `loc_l4c`, export folders `loc-dry-l4c*`) can be dropped.
