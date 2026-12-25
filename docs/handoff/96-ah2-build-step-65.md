# 96 · AH2: build step 65 and `work_about`

Card AH2 of `docs/specs/about-here/PLAN.md` (spec: SPEC.md section 5, rules 1-10; checks A8, A9). Branch
`ah2-build-step`. Builder session, 25 Dec 2026. The gate `agent_site_about` stays closed; no migration.

## What was built

- **`etl.about_rows(p_candidates regclass)`** (`etl/build/00_rules.sql`): one row per work and part that
  rules 1-10 allow, whatever the gate says. It raises an error when `bld.place_centre` is empty, and
  returns nothing when `gz` is not loaded.
- **`etl.about_placements(p_candidates regclass)`** (same file): the rows of `etl.loc_site_placements`, in one
  pass. The original took 34-43 s over the readers' real answers, and step 65 runs at every build; this
  takes 0.25 s. `loc_agent_rules.sql` is not touched; a test holds the two equal.
- **`etl/build/65_about_here.sql`**: `bld.about_would` always; `pub_next.work_about` always created, filled
  only while the gate is on. It writes no other table.
- **`etl/build/swap.sh`**: `work_about` in the required list.
- **`src/lib/loc/about.int.test.ts`**: 24 tests on mock tables in rolled-back transactions.

## Where the plan and the code or spec disagreed

1. **`work_id` is `bigint`, not `text`.** `pub.work.work_id` and `pub.work_place.work_id` are bigint, and the
   tile joins on them. AH5 must read it as bigint.
2. **Outlines get no marker: 522 works fewer.** SPEC section 5 says "Where the list gives an outline and
   no point, there is no marker"; the PLAN takes `gz.feature.pt`, which for an OpenStreetMap building is a
   point worked out from its outline. The spec was followed (`geometrytype(f.geom) = 'POINT'`), and the lead
   decided to leave these works out. A later card may add them, with the outline itself drawn, its own
   marker sentence and its own stratum in the read.
3. **`admin_conflict` is a column, not a flag** (1,886 unflagged DGHS points have it). SPEC rule 3 names it, step
   37 does not test it; `about_rows` does.
4. **Rule 6 is checked twice:** on the record's best place (as step 37) and on the work's finest place after
   step 40, so a marker always lies in the place shaded for the work. Rule 7 likewise.
5. **Rule 10, several records:** besides different picks for one part, records naming different numbers
   of institutions give no marker. Today every work has its items on one record, so this is a guard.
6. `how.feature` also has `union_bn` and `upazila_bn` (the page is Bangla first). `union` and `upazila` are where
   the point lies, since NSDI gives no such names of its own. `readers` is a count, as in step 37.
7. No separate index on `work_id`: the primary key `(work_id, part)` serves it.

So step 37 and `about_rows` differ in more than the PLAN's two rules. The function's header lists each, and
"same rule as step 37" names every pick of the mocks that 37 places and a marker does not.

## What was measured

- `about.int.test.ts`: 24 of 24; `loc.int.test.ts`: 10 of 10 (throwaway database).
- 21 mutations of `about_rows` (each rule taken out or loosened in turn): the tests failed on every one.
- `etl/build/test_rules.sql`, loaded as the nightly loads it, in a throwaway database: all pass. No new case
  there: `about_rows` needs tables, and there is no new pure helper.
- **Gate closed changes nothing else:** a test takes a checksum of every table of `pub_next`, `bld`, `gz` and
  `app` before and after step 65, gate closed and open: all others identical.
- **Scale run** in a throwaway database (dropped), with copies of the live places, items and features and
  the readers' answers from `deshmap_test`: step 65 took **2.7 s** and gave **15,470 would-draw markers on 15,259
  works** (NSDI 13,301, OpenStreetMap 1,093, DGHS 1,076; the reviewer reproduced these counts), 0 published. With outlines: 16,004 on 15,781. The PLAN
  expected 16,000-16,900 works. The landmark rule takes 87, `admin_conflict` 1. No fact held a coordinate or
  an id, and every marker was at its list's own point. Its place centres lacked the HDX points of step 30.

## Known limits (from the review)

- Rule 7 drops 365 items on 135 features where one work names the union and another only its own upazila (same
  as step 37).
- `best` takes one place per record: 27 of the 253 rule 6 losses lie in another place the record names.
- A sibling record whose readers disagreed or found no site does not block a marker.
- Rule 4 is in degrees, so its reach differs slightly north-south and east-west.

## Not done

- The real build with step 65 has not run (orchestrator, under the lock), nor has `swap.sh`.
- Docs beyond this file are AH9's.

## For R2 (draft PR #31): the lines of `etl/build/from.sh`

Made by that branch's own `etl/build/steps.ts` with this card's files. In the `steps` line, `65_about_here` goes
after `60_firm_office`. It makes `bld.about_would` and `pub_next.work_about` and changes no earlier table, so
there is no `changes` line.

```
65_about_here needs bld.place_centre bld.place_up pub_next.loc_candidate pub_next.place pub_next.record pub_next.record_place pub_next.work pub_next.work_place
65_about_here outside app.loc_answer gate:agent_site_about gz
```

Two existing lines change (`bld.place_centre` is now read after steps 40 and 50):

```
start 40 reuse bld.place_centre bld.place_cur bld.place_up bld.record_place
start 50 reuse bld.place_centre bld.place_cur bld.place_up bld.work_place
```

To start at 65 (PLAN section 6b, step 8), new lines:

```
start 65 copy pub_next.loc_backtest pub_next.loc_candidate pub_next.place pub_next.place_alias pub_next.place_hint pub_next.record pub_next.record_place pub_next.road pub_next.road_unit pub_next.work pub_next.work_place pub_next.work_road
start 65 keep pub_next.firm pub_next.office
start 65 reuse bld.build_day bld.place_centre bld.place_cur bld.place_up
```

R2 also edits `swap.sh`; its `from.test.sh` runs the swap's refusals, so its mock may need a `work_about`.

## For the reviewer

Try first: the `ok` CTE of `about_rows` against step 37's; then points 2 and 4 above.
