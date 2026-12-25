# 101 · AH6: "about here" on the map: ring, disc, legend row, taps (off)

Card AH6 of `docs/specs/about-here/PLAN.md` (checks A2-A6, A9, A12, A13). Branch `ah6-map`, with
AH7's branch merged in for its words and place line. Builder session, 25 Dec 2026. No migration, no
new address, no new dependency.

**Before the merge: the hard rule is not in this branch.** The new "Location honesty" text of SPEC
section 15 goes into `CLAUDE.md` with the first code that draws a marker, which is this card. The lead
session adds it itself. Only the matching comment in `glossary.ts` is here.

## What was built

- **`HomeView.about`**: the map page asks `aboutSource()` on the server; null when it is `none`,
  else the key row's words. The browser's map adds the marker's layers and taps, and the key its row, only then
  (`MapController.setAbout`). The switch alone is not enough: a browser may keep a tile with markers
  for up to 65 minutes. If the answer changes during a visit, the next navigation adds or removes them.
- **The ring** (`images.ts`, `dm-ring:<theme>:<stage>`): 18 px, eight dashes of 2.5 px in the stage
  colour over the paper at 85%. No glyph, white ring or shadow. From zoom 12, the same size at every
  zoom, above the shading and outlines, below the road lines, chips and pins, `icon-overlap: never`.
- **The disc** (`about-disc.ts`): 1,000 m round each marker of the chosen work, 10% fill, dashed edge.
- **Taps** (`tap.ts`): pin, road, marker, then chip or place. A marker answers within 22 px.
- **The key's row** (`loc.about.legend`), at the union tier.
- **For a screen reader** (`loc.about.aria`): the preview says "{headline}: about here, not exact".

## Where the plan and the code differ

- **The disc is an outline (GeoJSON), not a `circle` layer.** A circle layer cannot draw the dashed
  edge the spec asks for, and it goes when the marker's tile leaves the screen, which at zoom 17 is
  while the disc still covers it. The points come from the map's own tiles, never from the page.
- **No new zoom cap.** No link frames a marker: a place or work is framed at 12.5 at most
  (`frameMaxZoom`), under the plan's 14. A test holds that for every tier. `map-return.ts` is untouched.
- **Layer order.** SPEC section 4 had the ring above the road lines, against A3. The lead ruled on
  25 Dec 2026 that A3 governs: ring and disc lie under road lines, chips and pins, and a tap on an
  overlap goes to the exact drawing. The spec's line is corrected.
- **A12**: marks on a canvas have no accessible name of their own (pins neither), so the words are in
  the preview. On a phone a tap opens the story, whose place line (AH7) says it.

- **Words.** The plan puts them in `map`, which every page gets, so they were in pages with the switch
  off. They are in `loc`, on the server only; the key's row gets its words from the page.

## For the reviewer

- On a phone with the sheet at half, the key now takes one more line of the little map that is left
  (the row's words are the spec's). Look at the `z12` screenshots.
- The e2e runs count rate limits in `app.rate_limit` of the database in the settings, which is the
  live one. These runs used read-only sessions and a stubbed limiter, in a private copy only.
- `docs/DESIGN.md` and the other doc sections are card AH9's.

## AH6b: names of the base map no longer hide rings (25 Dec 2026)

The reviewer's finding at 3fe0bcc: a ring under a river's name was not drawn at zoom 14, 15 and 17,
and a tap there opened the union. Built to the lead's ruling (SPEC §4 line and check A14 added).

- **Why.** MapLibre places symbols one layer at a time from the top of the stack down. A symbol
  placed later gives way to one placed earlier unless its overlap is `always` (6.21.0, read in
  `pauseable_placement.ts` and `collision_index.ts`; Context7 docs agree). Base-map names lie above
  all DeshMap marks, so they were placed first and a ring with `icon-overlap: never` lost to them.
- **Mechanism: two layers on one source** (`aboutRingLayers` in `data-layers.ts`):
  - `dm-about`, the ring people see and tap. It stays where it was, below roads, chips and pins (A3),
    now with `icon-overlap: always` and `icon-ignore-placement: true`. Nothing hides it, and it
    takes no room from anything. `queryRenderedFeatures` still finds it, because MapLibre keeps
    ignored boxes in a grid of its own (`ignoredGrid`) and queries both grids.
  - `dm-about-room`, never seen (`icon-opacity: 0`). It is the same picture with `icon-padding: 0`,
    `icon-overlap: always` and placement not ignored, just under the selected chip, which is the top
    layer. It is placed before every base-map name, so a name that would lie over a ring is not
    drawn. The ring is never moved. Both layers read the works tiles' `about` layer: the tiles are
    unchanged, and no request is added.
  - A circle layer was not used: it cannot draw the dashed stroke.
- **Rings may now overlap each other** where they crowd. Before, one hid the other. The SPEC's
  crowding cell now says so.
- **Side effect, ruled by the lead, 25 Dec 2026: accepted.** A count chip whose box would cover a ring now gives way
  to the ring, just as a name does. The chips sit below the base-map labels, so they are placed
  after them, and the room has to come before the names. No layer order can put the room after the
  chips and before the names. The place stays shaded and its tap is unchanged, and the selected
  place's chip (overlap `always`) is never hidden. The only way to keep such chips would be to change
  how chips and names collide on main, which this card does not do.
- **Taps** (`tap.ts`): pin, then road, then a chip exactly under the finger, then a marker, then the
  place. Before, a marker came ahead of a chip under the finger. Now a chip drawn over a ring keeps
  its tap.
- **Switch off or gate closed:** `addAboutLayers` is not called, so there is no `dm-about*` layer or
  source. The existing `about-off` check for any layer starting with `dm-about` covers the new layer.
  `e2e/about-off.spec.ts` is unchanged.

**Tests.** Unit tests: `tap.test.ts` (marker before place and before a chip that is only near; a
chip under the finger beats a marker), `data-layers.test.ts` (the ring has overlap `always` and
ignores placement; the room is an unseen copy on the same source, not ignored, padding 0, just
under the selected chip and above the pins, chips and roads). In `e2e/about-map.spec.ts`:
- new: a ring under a base-map name, at zoom 14, 15 and 17. The test finds a drawn name on the open
  map, puts a test point there (with the ring's own two layers copied onto a GeoJSON source), and
  checks with `queryRenderedFeatures` that the ring is drawn and no name is left at that spot. It
  then taps the ring and expects `workClick` with `about: true`, not `placeClick`. It also checks
  that the room lies above every base-map symbol layer in the real style.
- changed: a pin over a ring now leaves the ring drawn (before: hidden), and the pin is on top and
  takes the tap.
- unchanged: a road over a ring is drawn on top and takes the tap.

**First try at the browser run (stopped).** With the database opened read-only (`DATABASE_URL` with
`default_transaction_read_only=on`, which `postgres` passes on as a startup setting; checked: a
write is refused with 25006), the dev server on 3391 served `/api/health` and `/` (200). Every map
tile gave 500, though. `rateLimit()` (`src/lib/http/rate-limit.ts`) runs
`insert into app.rate_limit … on conflict … do update` before every `/api/tiles/*` answer (and
before most other `/api/*` answers), so no map can be drawn read-only. Per the lead's rule I stopped
there and did not fall back to the normal settings. The smallest change that would let the e2e
tests run without live writes: in `rateLimit()` and `giveBackHit()`, when `DESHMAP_E2E=1` and, say,
`DESHMAP_RATE_LIMIT=memory`, count in a per-process `Map` instead of the table (about 15 lines and
a unit test), with the dev server started read-only as above. The e2e specs were type-checked and
linted but not run.

**The browser run, after PR #54 (`e2e-no-live-writes`) was merged in.** `playwright.config.ts` started
the server itself on port 3391, with `E2E_DB=read-only`: `default_transaction_read_only=on` in
`DATABASE_URL`, plus `DESHMAP_E2E=1` and `DESHMAP_RATE_LIMIT=memory`. Every server logged "rate limit:
in memory (e2e)". AI keys, VAPID and the admin key were unset, and mail went to a local outbox
folder. One worker, phone first.
- The first phone run of `about-map` and `about-work`: 11 passed, 5 failed. Two fixes:
  - **The new name test found no name.** The fixture's union (picked afresh from `pub`) has no
    base-map name on screen at zoom 14 around the marker. The test now looks a screen at a time
    around the marker, and at each zoom starts from the name found one zoom out.
  - **The `about-work` small-map test expected exactly one place name.** AH7's fix round 3 (the
    lead's ruling) leaves the name out where there is no clean spot, so it now accepts at most one,
    still never under a ring and never cut.
  - The five failed tests then passed on the phone.
- Desktop, `about-map` and `about-work`: 15 passed, 1 skipped (that test is phone only).
- `about-off`, unchanged: 5 passed on the phone and 5 on the desktop.
- The only write refused in all runs was `app.ai_request` (`requestAiText()`, from the work page's
  beacon). It is caught, and the page is unaffected. No other request answered 500.
