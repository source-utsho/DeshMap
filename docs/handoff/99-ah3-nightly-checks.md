# 99 · AH3: nightly checks of the "about here" markers

Card AH3 of `docs/specs/about-here/PLAN.md` ("The nightly checks (AH3)"). Branch `ah3-nightly-checks`. Builder
session, 25 Dec 2026. No migration; the build and the gate are untouched.

## What was built

- **`etl/check/about.ts`**: `ABOUT_CHECKS`, 15 checks (label and SQL, with the schema and the table of markers
  as parameters), and `aboutChecks()`, which runs them. They read the records, places, answers and
  gazetteer again, not `etl.about_rows` or the build's helper tables.
- **`etl/check/reconcile.ts`**: a part `aboutHere` of the step `locationEngine`.
- **The 15:** the PLAN's 14, and "markers of works with a pin or line on any of their records" (the build reads
  `work_place`, this reads `record_place` through every record of the work).
- **On the rows the closed gate keeps back:** `work_about` is empty until the gate opens, so the 14 rule checks
  also run on `bld.about_would`. One line, "about-here checks that fail on the markers the closed gate
  keeps back", gives how many fail, and its note names them.
- **`bld` is available there:** `etl/refresh.sh` runs the checks after the build and before the swap, in the same
  database. A check of the live `pub` leaves `bld` alone, as it may be of another build. With the gate open
  the two tables are the same rows, so the second run is skipped.
- Counts by list of both tables are printed and never fail.
- A `pub` with no `work_about` is "not built yet" and passes; a `pub_next` without it fails.

## What holds, and how it is known

- `about.int.test.ts`: 30 of 30 (5 new). All checks pass with the gate closed and open. 30 breakages, at least one
  per check: with the gate open each fails its own check and no other; with it closed, the 29 that are not
  about the gate each fail the kept-back line, which names that one check.
- **At scale** (throwaway database, dropped: live places, works, records and items, the readers' answers of
  `deshmap_test`; 15,405 markers, the same as AH2's count): 0 bad rows in every check. **2.7 s with the gate closed,
  2.2 s open**, beside the running refresh. Two planted rows (a pin on a record, a centre on a marker) were found.
- Live `pub`, read-only: "not built yet", ok.
- On live `pub`, of 25,497 works with a site item none has a pin or line on a record and not on the work.

## Where the plan and the code differ

- The checks are in `about.ts`, not exported from `reconcile.ts`: importing that file starts a run.
- "Whose places differ" counts every agreed pick on a current hash, as rule 7 was built (handoff 96), and also
  the places of the markers themselves.
- "Gone, flagged or not a site" also fails on `admin_conflict` and on a feature with only an outline; "on
  purchases" also on a marker of no work; "holding coordinates" also on the feature id anywhere.

## For the lead

- **The kept-back line fails the nightly, though nobody sees those rows.** A fault there would otherwise first
  stop a refresh on the night the gate opens. To make it print only, pass `true` as its `ok` in `aboutChecks()`.
- Reader answers imported between step 65 and the checks can fail "without two agreeing readers" or "whose
  places differ" (as for the agent pins): do not import during a refresh.
- On the live `pub`, an hourly update can give a marked work a pin; `pnpm test:data` then fails "on works drawn
  exactly" until the next build. The tile and the page already hide such a marker.

## Not done

- `reconcile.ts --only locationEngine` was not run on live (minutes of load beside the refresh). The new part was
  run on its own there.
- PLAN section 9 (measured) is left to AH9.
