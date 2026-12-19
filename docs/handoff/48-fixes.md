# 48 — Card 0: fixes (compass test, work_road minors, reconcile row split)

Branch `card-0-fixes` from `main` (f93d486). Three fixes, each its own commit. Nothing was written to the
live `deshmap` database or the warehouse. No gate was opened and nothing was deployed. Data changes
were tried only in the scratch database `deshmap_c0`, which has since been dropped.

## What was built

### (a) The compass test, and the frame loop that never stopped (`841a94d`)

`e2e/live-map.spec.ts` "standing still with a compass, the map is not drawn again" timed out at
`settled()` on every isolated run. The test was right: the app had a bug.

- **Cause.** The live follow loop (`src/components/live/follow.ts`) reads the bearing, zoom and glide
  back from the map each frame and eases them towards their targets. A turn could end about 0.11° to
  0.14° short of the heading. At that point a short frame (k ≈ 0.07 at 16 ms) moved the bearing by
  less than `cameraAt`'s 0.01° tolerance, so the camera was not moved. The loop still counted itself
  as `moving`, though, and asked for the next frame. From then on it ran for ever, and `data-moving`
  stayed `true`. On a real 60 fps phone this is a battery drain whenever the visitor stands still in
  "turning with you".
- **Fix.**
  - `turnTowards()` (`geo-math.ts`, with unit tests) eases the turn. Within `TURNED_DEG` (0.1°) it
    lands on the bearing itself.
  - While a turn, the zoom-in or the glide is under way, the camera is moved every frame, however
    small the step.
  - The next frame is asked for directly, not through `kick()`. `kick()` reset the clock, so every
    `dt` left out the time the tick itself took, and each step was smaller than the easing means.
- **e2e changes.**
  - A new step that always reproduces the bug: the map is put 0.125° short of the heading and must
    come to rest on it. Before the fix this step failed on phone every time; after it, it passes.
  - `mapAtRest()` (`e2e/fixtures.ts`) asks for one more frame and waits for its `idle`. `mapIdle`
    could answer while the last move's labels were still fading in. Those frames were then counted as
    the map being drawn again (`renders: 2` on desktop).
- DESIGN "Live map" (frame-loop paragraph) now says that a turn lands on its bearing and that the
  loop stops.

### (b) Card 1a's open minors in `pub.work_road` (`d42a071`)

- **Mapped rows with `ends = 0`.** Step 52 counted ends only for the pairs the name rule saw, which
  are works in scope with two rare ends.
  - In the scratch copy, 5,099 mapped rows had 0. Of these, 2,785 titles really hold 1 rare end of
    the road, 48 hold 2, 15 hold 3, 2 hold 4 and 1 holds 5. Those with 2 or more are works outside
    the name rule's scope.
  - Step 52 now keeps each road's rare ends per upazila in `bld.wr_rare`. `wr_cand` reads them, and
    the mapped rows are counted with `etl.road_ends_one_item`.
  - Measured after the change: only those 2,851 rows change. The named links and every count the
    step prints are identical (the outputs were compared with `diff`).
  - Nothing reads `ends` on mapped rows today: `roadLinks` (`src/lib/data/capture.ts`) and reconcile
    look at `named` only. The column now means the same thing on every row.
- **Heading + item in `road_ends_one_item`.** The rule reads the heading before the first item as
  one part on its own. `road_item_text` does it differently: it keeps the heading with the items that
  cite a code.
  - I measured the variant that reads the heading together with each item. It adds 12 of 36,746
    candidate pairs, and all 12 are wrong when read by hand. In each, the heading names the union or
    the scheme ("Daulatpur Union :", "SAHABAD UP", "Garidaha Union -", "Name of Package: … Muradnagar
    Upazila"), and one item happens to hold the road's other end.
  - 22 links rest on the heading alone. A sample of 10 is mostly right: the heading names the road
    and the items are works on it ("Maintenance of Boria takimara-Bhadalia bazar Road … (a) Earth
    Works (b) …").
  - So **the rule is unchanged**. Its comment now says why. Two `test_rules.sql` cases pin both
    sides: a heading that names the road gives 2, and a heading's union plus one item's end gives 1.
- **The Bangla title glued onto the last item** (step 52 joins `title_en . title_bn`). Reading the
  two titles as separate texts changes 0 pairs. No change was made.
- **Methods "0 … 8".** Migration 300's column comment predates 302, which widened the check to 0–9.
  The migration is not edited. LOCATE.md's intro now says methods 0-9, and its "Gates" section says
  that the comment is older than the check.

### (c) The reconcile row split has a unit test (`8c73ef4`)

`splitRows`, from f93d486, moved from `etl/check/reconcile.ts` to `etl/check/psql-rows.ts`. That was
needed to test it, because `reconcile.ts` runs `main()` on import. `psql-rows.test.ts` uses the exact
bytes psql 16 prints for `-At -F US -R RS`, checked on `deshmap-pg`. It covers:

- a field holding a line break
- a field holding a tab
- a value that ends in a newline
- a field of whitespace only
- empty and null values
- no rows

`tsx` resolves the new import (checked with a run that stops at the argument check, before any
database is touched).

## Decisions not in the brief

- `ends` on mapped rows is counted against the road's rare ends **in the work's own upazila**. It is
  counted whatever the work's type or scope, and it is 0 when the road has no rare end there.
- The heading+item minor was not "fixed": the data says the current rule is right. Only a comment
  and tests were added.
- `splitRows` moved into its own module, so it can be tested without running reconcile's `main()`.
- `e2e/fixtures.ts` gained `mapAtRest()`. Only the compass test uses it. The other `mapIdle` caller
  (`live-map.spec.ts`, the pinch test) is unchanged.

## Measurements

- Compass test, isolated, both projects (phone and desktop):
  - dev: **5/5** runs passed (36–40 s each)
  - `E2E_PROD=1` (`next build && next start` on 3244): **5/5** passed (30–42 s each; built at 841a94d, and the later commits touch no app code)
- Whole `e2e/live-map.spec.ts` on dev: 40 passed, 6 skipped (the skips are project-specific), 4.1 min.
- No `ERR_NETWORK_CHANGED` in these logs. This host's Docker network churn makes Chrome fail requests
  now and then. It broke two earlier exploratory runs (a places tile, a hydration) before warm-up.
- Step 52 in the scratch copy: about 2.5 min, before and after (the extra `bld.wr_rare` table costs
  nothing that shows).
- `test_rules.sql` in the scratch database: 611 cases, all pass (609 before, plus 2 new).

## Tests run

- `pnpm vitest run src/components/live etl/check`: 58 passed
- `pnpm typecheck`, `pnpm lint`: clean
- `test_rules.sql` in `deshmap_c0`, with `00_rules.sql` and its hooks loaded
- step 52 in `deshmap_c0` before and after, compared
- `E2E_PORT=3244 pnpm test:e2e e2e/live-map.spec.ts` (whole spec, dev), plus the compass test five
  times each on dev and on prod

## Left open

- The `00_rules.sql` change is a comment only, but it changes the rules file. The next nightly
  installs it, as always. Do **not** run `build.sh --only 52` on live by hand: see 46-road-named.md.
- `pub.work_road` is not on live pub yet (it arrives with the first nightly after card 1a is
  deployed). So the mapped-ends change was measured only in the scratch copy.
- Other `mapIdle` callers might have the same label-fade race. None were seen to fail. They were not
  changed.
