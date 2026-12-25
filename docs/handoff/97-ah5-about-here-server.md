# 97 · AH5: "about here" on the server: tile layer, reader, switch, e2e fixture (off)

Card AH5 of `docs/specs/about-here/PLAN.md` (checks A1, A8 and A11, the tile's part of them). Branch
`ah5-server` from `origin/main` 88bff10. Builder session, 25 Dec 2026. No migration, no new address.

## What was built

- **`aboutHere()`** (`src/lib/switches.ts`): `DESHMAP_ABOUT_HERE`, on only for the exact word "on".
- **`aboutSource()`** (`src/lib/data/about.ts`): the one question tiles and pages ask. `none` unless the
  switch is on, the gate `agent_site_about` is open **now**, and `pub.work_about` exists. A missing
  table, gate row or gate table is `none`, not an error. With the switch off it asks the database
  nothing. It is never remembered, so a "missing" cannot outlive the build that makes the table.
- **`getAboutForWork(workId)`**: a work's markers (`pub.work.work_id`, not the anchor record id), in
  part order; empty for a work with any P1/P2 row. No feature id, record id or reader's label in it.
- **The `about` layer in `worksTile`**, from zoom 12: `rid`, `st`, `wt`, `ls` and the point; no feature
  id, since a work may have two markers. Stage and "drawn exactly" are read live from `work_place`.
- **The tile route's cache key** ends with the source's tag (empty, the table's oid, or the
  fixture's hash). If the table goes between the look and the cut, the route looks again once.
- **`src/lib/loc/about.ts`**: `ABOUT_LISTS`, `ABOUT_MIN_ZOOM`, `DISC_M`, `aboutListKeys(list)`.
- **The fixture** (`src/lib/data/about-fixture.ts`): rows from the JSON file `E2E_ABOUT_FIXTURE`, only
  while `DESHMAP_E2E=1`, in any build. They stand **in place of** the table's rows and need no open
  gate, but the switch still decides.
- **e2e**: `writeAboutFixture()` and `worksTileAt()` in `e2e/fixtures.ts`; `E2E_ABOUT=1` in
  `playwright.config.ts` runs `about-*` (not `about-off`) with the switch on. `src/test/mvt.ts` reads
  a tile's layers and properties.

## What holds, and how it is known

- **A1:** `e2e/about-off.spec.ts`, with markers given to the server: no tile layer, no words on the
  work page, map key, /data or place page. `map.int.test.ts`: the tile is the same, byte for byte.
- **A8:** a P1 or P2 row takes the marker out of the tile and the reader, also when added later.
- **A11 (tile):** the keys are exactly `rid`, `st`, `wt`, `ls`.
- `about.int.test.ts` runs the real table path on a made-up `pub` in a rolled-back transaction of the
  test database: every gate and table state, and `work_id` as `bigint` and as `text`.
- The tile route's `route.test.ts`: no tile cut for another state of the markers is served, and a table
  that goes between the look and the cut gives a tile, not a 503. Each fails when its line (the tag in
  the cache key, the second look) is taken out; both were tried.
- `about-fixture.test.ts`: dead in a production build without `DESHMAP_E2E=1`, though the file is there.

## Where the plan and the code differ

- The plan gives `work_about.work_id` as `text`; `pub.work.work_id` is `bigint`. The code casts, so
  either type of that id works. The **anchor record id** (what `pub.place_hint.work_id` holds) would not.
- The plan lets the gate act at the next build. Here it is also read live, so closing it hides at once.
- The plan's e2e guard is "outside production, or `DESHMAP_E2E=1`"; here `DESHMAP_E2E=1` is always needed.
- Added beyond the card's list: `e2e/about-tile.spec.ts` (proves the fixture and the switched-on route)
  and `src/test/mvt.ts`.

## For the next cards

- **AH6:** a browser may reuse a tile with markers for 5 minutes, and for up to 65 minutes in all while
  it asks again (the tile route's `cache-control`), after the switch goes off or the gate closes. So
  the page asks `aboutSource()` on the server and the map adds the layer, its taps and its legend row
  only when the answer is not `none`; the switch alone (`aboutHere()`) is not enough. A work's `wp.stage` can differ from `work.stage`; the fixture picks works
  whose `wp.stage` is `under_way`, which the map shows by default.
- **AH7:** the `loc.about.*` keys of `aboutListKeys` do not exist yet; add them with the words. `about-off.spec.ts` does not open the
  story sheet (nothing on it reads markers yet): add that check with its place line.
- **AH8:** `aboutCounts()` and `aboutCountForPlace()` are not here (the card's list gives them to AH8). Ask
  `aboutSource()` first and keep its `tag` in any `memo` key.
- **AH9:** the docs sections are untouched.
- The e2e server does not start in a worktree whose `node_modules` is a link (Turbopack refuses it): run
  from a copy with a real one.
