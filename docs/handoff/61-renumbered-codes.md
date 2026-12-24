# 61 — Card B5b: LGED renumbered road codes (`road_code_renumbered`)

Branch `b5b-lged-renumbered`, rebased on `main` 559ad54. Nothing applied to the live database: no
migration, no build, no gate change. Everything was dry-run in private schemas (`b5b_etl`,
`b5b_bld`, `b5b_pub`, `b5b_app`, dropped afterwards) over the live `pub`. The warehouse was not read.

## What was built

- **The item cut** (`etl.road_item_text`, `00_rules.sql`; cases in `test_rules.sql`): bare item marks
  before a work word ("1 Improvement … 2 …", "a … b …", "A. …", "A)Periodic", "a. 287825162 -
  Improvement", "1.Construction", "Part-1: … Part-2:"), B5a miss C-691469. Used by method 1 and by
  the warehouse lines' name check (`bld.wl_road_name`); method 9 keeps the old marks.
- **`etl.road_item_clear`**: whether the item about a code was found (cut, or one item citing one
  code).
- **The firm name check** (`etl.road_name_end_words`, `etl.road_name_ends_found`,
  `etl.road_name_keyed_ends`, `etl.road_name_agrees_firmly`): two ends found, at most one missing,
  never the road's first or last end.
- **The rule** (`36_locate.sql`, `bld.road_renum_cand`, `bld.road_renum`): a refused citation looked
  for again on the 2014 map's N+k (k 1-60, same six digits, class 1-5); drawn P2 `road_code_renumbered`
  (licence `lged-renum`, site only) only when exactly one firm candidate, the item clear, the line checks passed, and
  the gate open. docs/LOCATE.md method 1 "Renumbered codes".
- **Gate** `road_code_renumbered` (`db/migrations/307_road_code_renumbered_gate.sql`, not applied):
  closed; bar a hand read of 100 or more at 95%.
- **Checks** (`etl/check/reconcile.ts`): every renumbered line has a method and a prefix, is within
  the cited-line distances, is a P2 `lged-renum` row on the cited code's N+k (k 1-60, a road class), and its
  LGED name agrees firmly with its own clear item.
- **Work page**: `how.method = road_code_renumbered` reads "LGED's 2014 map numbers this road X+k"
  (`src/lib/loc/how.ts`, test; `loc.how.road.renumbered` in bn and en), basis `named`.
- docs: LOCATE.md (the section, the gate table), DATA.md (the evidence row, the check),
  ARCHITECTURE.md (migration 307).

## Measured

Dry run 24 Dec 2026 (method 1 of `36_locate.sql`, schemas `b5b_*` over copies of `pub`; 13 min):

- would draw: 44,859 citations, 43,519 records, 44,820 P2 rows, **22,181 works**, of which **10,209
  have no P1/P2 today** (5,512 not finished); 9,934 roads, 259 upazila prefixes;
- refused: `renum_none` 116,639, `renum_item_unclear` 20,914, `renum_name_weak` 8,670,
  `renum_several` 8,304, line checks 367, `renum_not_a_road_class` 129;
- k: 1 5,241 · 2 2,954 · 3 2,492 · 4 1,985 · 5 1,649 · 6-10 6,944 · 11-20 9,359 · 21-40 10,398 ·
  41-60 3,837;
- warehouse lines: 97 of 19,092 agreeing rows no longer agree (the new item cut; 15 read, see
  LOCATE.md); `road_cited` unchanged (276).

## Hand read

100 seeded rows of the full run (rank `md5('b5b-gate-20261224:' || record_id || road_code)`), the
rows read while tuning left out: **98 right, 2 no** (98%, bar 95%). The two: P-1086386 (a branch
"from Shinga Muchipara-Jointa Rd. up to Baniargati …" drawn on Shinga Muchipara-Jointa Rd.) and
P-161779 ("Binerpota Bridge - Rajnagar Madrasa via Khejurdanga Binerpota R&H Rajnagar Bazar road" on
"Binerpotha R&H to Rajnagar Bazar", unclear). Tuning: three reads of 100 on a seeded 3,000-record
run, the last 99 right.

## Open

- Licence `lged-renum` (review fix): in `UNPUBLISHABLE_LICENCES` (`src/lib/loc/licence.ts`, test),
  so these lines are on the site only, never in the CC BY bulk / OCDS file or the API, as the card
  asks. The owner may move them to `lged`; `road_named` and `road_cited` stay `lged`.
- Branch roads ("Road from <cited road> up to …", both hand-read misses): a refusing rule was not
  measured (it needs a full dry run, which waited for K2d); not added.
- To open the gate after merge: apply migration 307, then
  `etl/build/loc_gate_eval.sh road_code_renumbered hand_read_100 <n> <hits> "<note>"`.
- The RSDMS cross-check (LGED's road list against the 2014 map) is a later card (not before 25 Dec).
- Method 9 (`etl.road_ends_one_item`) keeps the old item marks; `etl.road_end_key` strips "zila",
  but dm_norm writes "jila", so that strip never fires (not changed here: method 9's answers would
  move without their own measurement).
- Class digits 0 and 9 are left out. A citing item that names a road only through "… Upazila Tanore
  Road ID" counts as naming a road (conservative for the warehouse lines, see LOCATE.md).
