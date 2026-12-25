# 79 — Faster refresh, card R2: `etl/refresh.sh from NN` and a faster step 36

Branch `r2-refresh-from-step`, cut from `main` at `5ccda7d`. (Number 78 is left for card R1, which
ran beside this one.) Nothing was deployed, swapped or run against the live `bld` / `pub_next`.

## What changed

- `etl/refresh.sh from NN [--build-only [--unverified]]` and `etl/build/from.sh`: rebuild from step
  NN on, with the earlier steps' tables copied from the live `pub` or kept by the last full build
  (docs/ARCHITECTURE.md "ETL: rebuilding from one step"). Starts 30, 35, 36, 37, 40, 50.
- `etl/build/build.sh` notes which run made each step (`bld.step_run`, `bld.build_run`), keeps the
  tables a later step changes just before each start (`bld.keepNN_<schema>_<table>`), and after
  step 90 fills `pub_next.build_info.build_id` and `steps`; `--resume NN` is what `from` calls.
- `etl/build/90_search_index.sql`: `build_info` gains `build_id` and `steps` (null until build.sh
  fills them).
- `etl/build/steps.ts` + `steps.test.ts`: the table of what each step needs, changes and reads
  from outside is read from the SQL; the test fails while `from.sh`'s copy of it disagrees.
- `etl/build/from.test.sh`: every refusal, on a scratch database it makes and drops.
- `etl/build/36_locate.sql`: five changes that leave the output as it was (below).

## After deploy

- **The first `etl/refresh.sh full` after this is deployed records the run ids.** Until it has
  swapped, `from` refuses ("no build has recorded which run made each step yet").
- `from` refuses after any hourly tender top-up since the build (it changes `src`, which steps 00
  to 35 read). In practice it can run between a nightly's swap and the next :35. Taking the hourly's
  rows over from the live `pub` instead would lift that; not done here.
- A full build now copies `bld.record_place` three times (keeps for starts 35, 36, 37) and
  `pub_next.loc_candidate` three times (37, 40, 50); `build.sh` logs the seconds of each keep.
  Measured cost: pending.

## Step 36

Slowest statements of the 25 Dec 2026 run (`journalctl`, `\timing`), and what changed:

| Statement | 25 Dec | Change |
|---|---|---|
| `m3_phrase` (`etl.site_phrase` per title) | 697 s | six workers instead of the two a 54 MB table gets |
| `road_renum_cand` | 547 s | the refused citations `materialized`: inlined, `etl.road_item_text` ran once per (citation, map road) pair |
| `loc_candidate` insert | 230 s | index on `bld.m3_item_payload (record_id)`: the per-item count scanned the whole table |
| `m3_pair` + `m3_pair1` | 105 + 32 s | one pass: `union all` then `group by`, not `union` then `group by` |
| `m3_title` + `purchase` update | 90 + 51 s | `etl.is_purchase` in the same parallel pass |

No rule, gate, threshold, method, precision, `etl.loc_*` hash function or payload changed.
Measured before and after, with the identical-output proof (`record_place`, `m3_item_payload`,
`loc_candidate`): pending (needs the refresh lock after the 25 Dec nightly).
