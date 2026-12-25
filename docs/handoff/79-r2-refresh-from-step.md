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
  Measured cost: pending.

## Step 36

Slowest statements of the 25 Dec 2026 run (`journalctl`, `\timing`), and what changed:

| Statement | 25 Dec | Change |
|---|---|---|
| `m3_phrase` (`etl.site_phrase` per title) | 697 s | six workers instead of the two a 54 MB table gets |
| `road_renum_cand` | 547 s | `etl.road_item_text` once per item into `bld.road_renum_item`, then the join on four workers (it ran once per (citation, map road) pair) |
| `loc_candidate` insert | 230 s | index on `bld.m3_item_payload (record_id)`: the per-item count scanned the whole table |
| `m3_pair` + `m3_pair1` | 105 + 32 s | one pass: `union all` then `group by`, not `union` then `group by` |
| `m3_title` + `purchase` update | 90 + 51 s | `etl.is_purchase` in the same parallel pass |

No rule, gate, threshold, method, precision, `etl.loc_*` hash function or payload changed.
Measured before and after, with the identical-output proof: pending (needs the refresh lock after
the 25 Dec nightly). The proof runs main's step 36 and this branch's on the same seed in private
schemas and compares, with `qid` left out (its numbering already differs between two runs of
main's code): every `bld` table step 36 makes (`road_prefix` … `m3_item_payload`) on all its
columns, `bld.record_place` whole, `pub_next.road` and `road_unit`, `pub_next.loc_candidate`
ordered with `input_hash`, `pub_next.loc_backtest` when built, and each table's column list (name,
type, order). Left out: `bld.road_renum_item` (only this branch makes it) and `m3_pair` (main's
in-between table, gone here).
