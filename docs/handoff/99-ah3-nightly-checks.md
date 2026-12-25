# 99 · AH3: nightly checks of the "about here" markers

Card AH3 of `docs/specs/about-here/PLAN.md` ("The nightly checks (AH3)"). Branch `ah3-nightly-checks`. Builder
session, 25 Dec 2026. No migration; the build and the gate are untouched.

## What was built

- **`etl/check/about.ts`**: `ABOUT_CHECKS`, 18 checks (label and SQL, with the schema and the table of markers
  as parameters), and `aboutChecks()`, which runs them. They read the records, places, answers and
  gazetteer again, not `etl.about_rows` or the build's helper tables.
- **`etl/check/reconcile.ts`**: a step `aboutHere` of its own; **`etl/check/summary.ts`**: the summary line and exit status.
- **The 18:** the PLAN's 14 (rule 6 on the work's finest place and on the record's best one, with step 65's 2 km), and "markers of works with a pin or line on any of their records" (the build reads
  `work_place`, this reads `record_place` through every record of the work); after the review, also "whose record is not one of the work's", "the
  readings of the work contradict" (rule 10: another number of institutions, or another agreed feature, on
  any of its records) and "licence or institution is not the list's".
- **With the gate open** `work_about` and `bld.about_would` must hold the same rows, every column; else it blocks.
- **What blocks (the lead's ruling, 25 Dec 2026):** a bad row of `pub_next.work_about` blocks the swap like any
  other check. `work_about` is empty while the gate is closed, so the 17 rule checks then also run on
  `bld.about_would`; a bad row there only prints, one line per failing check, under the table:
  `ABOUT-HERE (gate closed, not blocking): <check>: <count>; work ids (up to 5): …`
- **"On works drawn exactly"** blocks on `pub_next`. On the live `pub` it prints, with the prefix
  **`ABOUT-HERE (live pub, not blocking):`**, since there the gate may be open.
- The summary line counts these apart: `202 passed, 0 failed, 1 ABOUT-HERE not blocking`.
- A missing `bld.about_would` always blocks, and so does any row in `work_about` with the gate closed.
- **`bld` is available there:** `etl/refresh.sh` runs the checks after the build and before the swap, in the same
  database. A check of the live `pub` leaves `bld` alone, as it may be of another build. With the gate open
  the two tables are compared instead of running the rules twice.
- Counts by list of both tables are printed and never fail.
- A `pub` with no `work_about` is "not built yet" and passes; a `pub_next` without it fails.

## What holds, and how it is known

- `about.int.test.ts`: 34 of 34 (9 new); `etl/check`: 27 of 27 (3 new). 40 breakages, at least one per check:
  gate open, each fails its own check and no other; gate closed, the 39 on `bld.about_would` each print their one
  line and fail nothing; on a `pub`, each still fails, but for "drawn exactly", which prints.
  Four more make the two tables differ (all gone, half gone, one extra, one column). The 14 breakages added after
  the review passed every check before it.
- **At scale** (throwaway database, dropped: live places, works, records and items, the readers' answers of
  `deshmap_test`; 15,405 markers, the same as AH2's count): 0 bad rows in every check. **4-7 s with the gate
  closed, about 4 s open**, beside the running refresh. `reconcile.ts --only aboutHere` was run there: 7 planted pins gave one
  ABOUT-HERE line and exit 0 with the gate closed, a failed check and exit 1 with it open; an
  empty `work_about` with the gate open failed (15,405 rows missing).
- Live `pub`, read-only (`--only aboutHere`): "not built yet", exit 0.
- On live `pub`, of 25,497 works with a site item none has a pin or line on a record and not on the work.

## Where the plan and the code differ

- `aboutHere` is a step, not a part of `locationEngine`: a part's lines are dropped when an earlier part of its step
  fails, and `--only aboutHere` runs it alone in seconds.
- The checks are in `about.ts`, not exported from `reconcile.ts`: importing that file starts a run.
- "Whose places differ" counts every agreed pick on a current hash, as rule 7 was built (handoff 96), and also
  the places of the markers themselves.
- "Gone, flagged or not a site" also fails on `admin_conflict` and on a feature with only an outline; "on
  purchases" also on a marker of no work; "holding coordinates" also on the feature id anywhere.

## Operator rules

- **Read the `ABOUT-HERE` lines of the last refresh before drawing any read sample.** The sample comes from
  `bld.about_would`, and a bad row there stops nothing by itself.
- **Import no reader answers between step 65 and the checks.** Live loads happen only while no build runs.
  An import can also make `pnpm test:data` fail on the live `pub`, until the next build, once the gate is open.

## For the lead

- **Today a hit on the live `pub` means that something other than the hourly update changed `pub.work_place`, so the
  operator looks for that writer.** `etl/build/tenders.sql`, the only writer between builds, adds only P6 and P4
  rows, for new works (PLAN decision 5 says it can give a pin). The lead keeps "print only" there. "A pin or line on
  any of their records" still fails on the live `pub`.
- **Do not open or close the gate between step 65 and the checks:** the tables then differ and the swap is blocked.

## Not done

- The other steps of `reconcile.ts` were not run (minutes of load beside the refresh); they are unchanged.
- PLAN section 9 (measured) is left to AH9.
