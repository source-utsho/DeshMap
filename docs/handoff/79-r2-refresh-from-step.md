# 79 — Faster refresh, card R2: `etl/refresh.sh from NN` and a faster step 36

Branch `r2-refresh-from-step`, cut from `main` at `5ccda7d`. (Number 78 is left for card R1, which
ran beside this one.) Nothing was deployed, swapped or run against the live `bld` / `pub_next`.

## What changed

- `etl/refresh.sh from NN [--build-only [--unverified]]` and `etl/build/from.sh`: rebuild from step
  NN on, with the earlier steps' tables copied from the live `pub` or kept by the last full build
  (docs/ARCHITECTURE.md "ETL: rebuilding from one step"). Starts 30, 35, 36, 37, 40, 50, 65.
- `etl/build/build.sh` notes which run made each step (`bld.step_run`, `bld.build_run`), keeps the
  tables a later step changes just before each start (`bld.keepNN_<schema>_<table>`), and after
  step 90 fills `pub_next.build_info.build_id` and `steps`; `--resume NN` is what `from` calls.
- `etl/build/90_search_index.sql`: `build_info` gains `build_id`, `build_mode` and `steps` (null
  until build.sh fills them, `from_publish`).
- `etl/build/swap.sh` refuses a `pub_next` built by `from --unverified` (schema comment or
  `build_mode`).
- A run that redoes steps on the existing `bld` notes them `running` first (`from_invalidate`), so a
  run that dies half-way can never be built on. Every safety query fails closed. A full build that
  cannot note what it read notes `no_marks` and goes on.
- `etl/build/steps.ts` + `steps.test.ts`: the table of what each step needs, changes and reads
  from outside is read from the SQL; the test fails while `from.sh`'s copy of it disagrees.
- `etl/build/from.test.sh`: every refusal, on a scratch database it makes and drops.
- `etl/build/36_locate.sql`: five changes that leave the output as it was (below).

## After deploy

- **The first `etl/refresh.sh full` after this is deployed records the run ids.** Until it has
  swapped, `from` refuses ("no build has recorded which run made each step yet").
- `from` refuses after any hourly tender top-up since the build (it changes `src`, which steps 00
  to 35 read). In practice it can run between a nightly's swap and the next :35. See "Open: from
  after an hourly top-up" below.
- Like `build.sh`, `from` installs the working copy's rules into the live `etl`. If they differ
  from the rules the live `pub` was built with, the hourly top-up refuses each hour until a build
  with them is swapped. So `from --build-only` with changed rules pauses the hourly until the next
  swap. `from NN` also rewrites the `bld` tables of steps NN on (step 36: `bld.m3_item_payload`,
  which reader sessions read), as a full build does. The hourly reads no `bld` table
  (`tenders.sql` uses `etl.upazila_phrases` over `pub.place_alias`; it only names
  `bld.title_upazila` in a comment).
- This card's timing runs do neither: they run step 36's SQL in the private schemas `r2_pn` /
  `r2_bld` with the live `etl` rules. They install no rules and write nothing in `bld`,
  `pub_next` or `pub`.

## Open: `from` after an hourly top-up (worked out, not built)

What the hourly changes (`etl/build/tenders.sql`, in place, in one transaction):

- `src` gets the new or changed tenders.
- `pub.record`: the rows of changed tenders are deleted and inserted again; new tenders are
  inserted.
- `pub.work`: new works, and the tender fields and stage of the works touched.
- `pub.work_place`: a new work gets one row, `no_location_yet`, or a `title_upazila` P4 row when
  its title names its upazila.
- `pub.record_place`: those `title_upazila` rows.

`bld` is never touched.

If `from 36` ran after a top-up with the `src` mark ignored, it would copy `pub.record`, hourly
rows included. But `bld.record_place` (kept before step 36) has no row for a new tender, and for a
changed tender it has the places read from its old text. What would go wrong:

- a new tender's work loses its `title_upazila` P4 place and is built unplaced (P6, from step 40
  on);
- a changed tender keeps the places of its old text. Its record row, stage and cancellation are
  new, because steps 50 on read `pub_next.record`;
- nothing is lost from `record` or `work`, so the checks' counts against the warehouse still
  match.

The smallest safe design:

1. Narrow the `src` mark. Record, in `bld.build_run.marks`, the last `src` load of each mode.
   For starts of 36 and later, accept a change when every load since the build is a `tenders`
   load.
2. In `from_prepare`, after the restore, add the hourly's `pub.record_place` rows of
   `evidence = 'title_upazila'` for records with no row in `bld.record_place`. This is what the
   live site shows for them.
3. Log how many tenders came from the hourly with places from the old text. The next nightly
   reads them whole.

This gives a `pub` equal to "the last full build, plus the hourly as the hourly placed it, plus
the rebuilt steps": what the site shows today between two nightlies. It is not equal to a full
build: a full build would run steps 30 and 35 on the new text. About 40 lines plus tests; best as
its own card.

Gates and answers are not a blocker in the same way:

- a gate that only steps 36 and later read never blocks `from 36` (tested: `gazetteer_b`). Only
  `typed_coords`, read by step 30, blocks it;
- new reader answers or votes block only `from 40`, `from 50` and `from 65`, because steps 37 and
  38 read them (and 50, before 65); `from 37` takes them. `from 65` takes no gate change at all:
  steps 36 and 51 read every gate (`gate:*`).
- A full build now copies `bld.record_place` three times (keeps for starts 35, 36, 37) and
  `pub_next.loc_candidate` three times (37, 40, 50); `build.sh` logs the seconds of each keep.
  Measured by the same copy into a private schema (24 Dec data): `bld.record_place` 10.2 s
  (462 MB), `loc_candidate` 0.5 s, so about 32 s a full build.

## Step 36

Measured 25 Dec 2026, 22:18 to 23:38 (Dhaka), on one seed taken from the live build of 22:12
(main 0a29e2c's rules, the gate `road_code_derived` open): main's step 36 (`etl/build/36_locate.sql`
at 0a29e2c, unchanged since 1f9a3fd) and this branch's, one after the other under the refresh lock,
in the private schemas `r2_bld` / `r2_pn` (dropped afterwards). Seconds per statement (`psql -e`,
`\timing`):

| Statement | main | branch | Change |
|---|---|---|---|
| `m3_phrase` (`etl.site_phrase` per title) | 690 | 302 | six workers instead of the two a 54 MB table gets |
| `road_renum_cand` | 552 | 10 + 276 | `etl.road_item_text` once per item into `bld.road_renum_item`, then the join on four workers (it ran once per (citation, map road) pair) |
| `loc_candidate` insert | 365 | 0.5 | index on `bld.m3_item_payload (record_id)`: the per-item count scanned the whole table |
| `m3_pair` + `m3_pair1` | 107 + 33 | 64 | one pass: `union all` then `group by`, not `union` then `group by` |
| `m3_title` + `purchase` update | 90 + 51 | 114 | `etl.is_purchase` in the same parallel pass |
| `m3_kcand` | 99 | 74 | unchanged SQL |
| `road_derived_cand` (RD1) | 389 | 380 | unchanged; now the slowest statement |
| **whole step** | **2,894** | **1,730** | 40% less |

The 25 Dec morning run's 2,261 s came from older code and other inputs; compare the two columns
above, which share one seed.

No rule, gate, threshold, method, precision, `etl.loc_*` hash function or payload changed. **The
output is identical.** The proof compares the two runs with `qid` left out (its numbering already
differs between two runs of main's own code: tested twice, the same tables move):

- 40 tables compared on all their columns: every `bld` table step 36 makes (`road_prefix`,
  `road_cite`, `road_cite_judged`, `road_renum_cand`, `road_renum`, `road_unit_cite`,
  `road_derived_cand`, `road_derived`, `loc_conflict`, `m3_rec` … `m3_item_payload`),
  `bld.record_place` whole, `pub_next.road`, `road_unit` and `loc_candidate`. Same column lists
  (name, type, order), same row counts, same qid-free hashes in all 40;
- in sorted order, row for row: `record_place` (2,579,683 rows), `m3_item_payload` (39,442),
  `loc_candidate` (39,442, whole rows and with `input_hash` and payload), `road` (88,697) and
  `road_unit` (479);
- the RD1 block ran in both runs (`road_unit_cite` 2,158, `road_derived_cand` 24,047,
  `road_derived` 48,108 rows): the proof fails if either run skipped it;
- only `qid` moved, in `m3_accept`, `m3_best`, `m3_cand`, `m3_item`, `m3_item_cand`, `m3_item_cj`,
  `m3_item_payload`, `m3_judged` and `m3_query`; no reader or map table carries a `qid`;
- left out: `bld.road_renum_item` (only this branch makes it), `m3_pair` (main drops it itself),
  `pub_next.loc_backtest` (only a LOC_EVAL build makes it);
- what step 36 reads outside those schemas (the gates with their thresholds, `gz`,
  `etl.rules_md5()`) was the same before the first run and after the second.

Two earlier proof runs that day skipped the RD1 block in both versions (a fault of the measuring
scripts, not of step 36: the block's guard names `'pub_next'` in a string). Everything else
matched in them too; the scripts now check every guard before running.
