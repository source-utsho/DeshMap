## Round 2, X2: the camera view (branch `x-phone`)

On a phone, the camera pane (the right of the three panes, `?pane=camera`) is now the camera view.
After a start card and one tap, the rear camera fills the pane. Cards float over it for the works
within about 1 km that have an exact site (P1 pin) or a road line (P2). Each card stands at the
work's direction and distance. Works known only to their union are counted in a bottom tray and
never placed. A list takes over when the camera, the compass or the GPS is not good enough.

Behaviour: docs/DESIGN.md "Camera view", "As built (X2)". Code map: docs/ARCHITECTURE.md "The camera
view", the module map row, "Tiles", i18n and "Performance budget".

Worktree `/home/deshloop/work/deshmap/.claude/worktrees/x-phone`, branch `x-phone`, on top of X3
(e4c8630). Dev port 3256. Not merged, not deployed. Every server I started is stopped.

### What was built

- **`src/components/camera/CameraPane.tsx`** replaces X3's placeholder and keeps its props (`active`,
  `onList`). It adds `onMap`, `version`, `openStory` and `onPlace`. It is its own chunk, loaded on
  demand by `Panes`. It contains:
  - **The start card.** Nothing is asked for before its button. It also has a quiet "আজকের তালিকা
    দেখুন".
  - **The button.** Inside the one tap it asks for:
    - the camera (`getUserMedia`, `facingMode: environment`);
    - the GPS (`LiveSensors` from the live map, with its battery saver);
    - on an iPhone, the compass (`askCompass`).
  - **Its own orientation listener.** It reads the heading of the back camera (see "Direction"
    under Deviations).
  - **A frame loop.** It low-pass filters the heading (τ 180 ms) and writes each card's `transform`
    straight to the DOM. There are no React renders per frame.
  - **Pills for works out of view.** "← ৮টি" and "৪টি →".
  - **The list fallback**, the calibration hint, the tray, "কেন প্রায়?" and the controls (map,
    shutter, list/cards).
  - **Stopping.** Leaving the pane or hiding the page stops the stream's tracks, the GPS and the
    compass. Coming back in the same visit starts the camera again without the card.
- **`src/components/camera/ar-math.ts`** holds the pure rules, with tests:
  - `bearingTo` and `cameraHeading` (the direction of the back camera from alpha, beta and gamma);
  - `visibleFov` (66° on the long side of the picture, cropped to the pane by `object-fit: cover`)
    and `projectX` (pinhole);
  - `nearestOf` and `worksNear` (a line counts by its nearest point; nearest first; an open tender
    first at the same 10 m; a work in two tiles is counted once);
  - `listReason` (no compass, compass worse than 30°, or GPS worse than 50 m);
  - `layoutCards`: at most 6 cards; nearer works stand lower and larger; a card that would overlap
    steps up and is dropped if it finds no room; works out of view are counted per side; no
    scaling under reduced motion.
- **Data: `GET /api/tiles/cards/12/{x}/{y}`**, a new layer of the existing tiles route.
  - It is JSON and exists **at zoom 12 only**; any other zoom is a 404.
  - Server: `src/lib/map/server/camera.ts`. Types, `tileOf`, `tilesAround`, `cameraTilePath` and
    `shortTitle` are in `src/lib/map/camera-tile.ts`.
  - It holds the works the works tiles draw there with the map's default stages: same
    `workConditions`, P1/P2 only. Each work has:
    - the card fields from `loadCards`;
    - the official title, cut at a word near 140 characters;
    - its sites or stretches, with 5 decimals and lines simplified by 0.00003°.
  - It also holds each union-tier place reaching into the tile, with `nw`/`nx` from the map's
    in-memory counts.
  - It is cached in the tile LRU and goes through the same rate bucket, `tiles:ip`.
  - The phone fetches the 1-4 tiles its 1.1 km reaches into. It works out its union on the phone
    from the near-me outline files (`AreaFinder`).
- **`Panes.tsx`**:
  - renders the camera pane with the new props;
  - adds `choosePlace` for the tray's "তালিকা": back to the map, then, once the Back has landed, the
    shell's `selectPlace` with the sheet at half;
  - takes `selectPlace`, which `HomeShell` now passes.
- **`formatMonthYear`** in `src/lib/format`, for "জুন ২০২৬" on cards (+ test).
- **i18n `camera`** (bn/en). The placeholder's `story.camera.coming.*` keys were removed.
- **Docs:** DESIGN "Camera view" as built, plus the "Round 2" intro and "The three panes"
  placeholder line; ARCHITECTURE as above; SPEC route table (`cards`).

### How to run and test

```
cd /home/deshloop/work/deshmap/.claude/worktrees/x-phone
set -a; . ~/services/deshmap/deshmap.env; set +a; unset DESHMAP_ORIGIN
pnpm typecheck && pnpm lint && pnpm test
pnpm test:int                    # includes src/lib/map/server/camera.int.test.ts
unset DESHMAP_PREVIEW_KEY
E2E_PORT=3256 pnpm test:e2e e2e/camera.spec.ts
E2E_PROD=1 E2E_PORT=3256 pnpm test:e2e e2e/map-budget.spec.ts e2e/camera.spec.ts e2e/panes-stories.spec.ts e2e/map-journeys.spec.ts e2e/live-map.spec.ts
```

Screenshots are written to `e2e/screenshots/x2-camera-{start,cards,help,list}-{bn,en}.png` and
`x2-camera-tray-phone.png`, at 360×740. They are not committed.

`e2e/camera.spec.ts` covers the phone only; the desktop runs are skipped. It runs Chromium with
`--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`. GPS is faked with Playwright
geolocation, and the compass with `deviceorientationabsolute` events. An iPhone's poor compass is
faked with `webkitCompassHeading`/`webkitCompassAccuracy` defined on such an event. The test works
out each expected direction from the camera tile with its own flat-earth arithmetic. It checks:

- **The start card:** no `getUserMedia` and no geolocation call before the button. After it, one
  camera request and the fake picture playing.
- **Card placement:**
  - facing a work puts its card within 14 px of the centre, and a work more than 90° away is not
    drawn;
  - turning 10° right moves the card left by more than 30 px, and the arrow settles at −10° (±0.5°);
  - turning to the other work brings that one to the centre;
  - out-of-view counts appear at the edges;
  - at most 6 cards, and none overlap;
  - a card tap opens `/s/<id>`.
- **The tray:** its wording. In Tetuljhora it reads "১৫টি কাজ, সঠিক জায়গা প্রকাশিত নয়", the
  live map's number for that union. Its "তালিকা" opens `?place=UN-3369` with the sheet at half and
  no pane.
- **Network:**
  - every `cards` request is zoom 12;
  - no URL carries the visitor's coordinates to 3 decimals, including after a 300 m walk;
  - no POST and no request body.
- **Leaving the pane:** every track is ended. Coming back gives a live track again without the
  card.
- **Camera refused (NotAllowedError):** "how to allow" text, then the list, nearest first (the same
  first work as the test's own sum), with "প্রায় N মিটার" and no cards.
- **No compass:** after 3 s, a list with reason `compass`.
- **iPhone accuracy:** ±40° gives the hint plus a list (`poorCompass`). ±12° clears the hint and
  cards float. GPS at ±120 m gives a list (`gps`, "মোটামুটি").
- **Screenshots** in bn and en.

### Measured

- **Unit:** `pnpm test` 97 files, 1036 tests. New: `ar-math.test.ts` (18), `camera-tile.test.ts`
  (4), and 3 cases in `format/index.test.ts`. `pnpm typecheck` and `pnpm lint` are clean.
- **Integration:** `pnpm test:int` 23 files, 125 tests passed, including `camera.int.test.ts`. On
  the busiest tile it checks:
  - the set of works equals SQL's;
  - each point equals one of the work's own P1 rows;
  - the card fields equal `loadCards`;
  - `nw`/`nx` equal the map's counts.
- **e2e, dev server on 3256, phone:** `camera.spec.ts` 8 of 8, then the tray test 1 of 1.
- **e2e, `E2E_PROD=1` on 3256, both projects:** `map-budget`, `camera`, `panes-stories`,
  `map-journeys`, `live-map`: **95 passed, 0 failed, 43 skipped** (6.1 min), the camera's 9 tests
  among them.
- **First-load JS of `/`:** `map-budget.spec` logs **168.9 KB in 10 files**, down from 169.3
  (Turbopack regrouped). Opening the camera pane costs its chunk, **9.4 KB gzip** (code plus both
  languages' words), and the sensors chunk shared with the live layer, 4.3 KB. Measured from
  `.next/static/chunks`, gzip -9.
- **`cards` tile:** for the busiest tile (3064/1754, 64 works and 12 places), 24.2 KB raw and
  **2.3 KB gzip**; a cut takes about 15-25 ms warm. The first request after a server start waits for
  compile and the map counts (3.8 s on dev).
- **Size:** `ar-math.ts` is 184 lines and `CameraPane.tsx` 549. The placement engine (maths plus the
  frame loop) is about 250 lines; the rest is the pane's states (start, refused, list, tray, help,
  calibration). This is more than the plan's "about 200".
- **Screenshots I looked at** (bn and en): start card, cards, help, list, tray.
  - Found and fixed from them: the out-of-view pills covered a card in mid-screen, so they moved
    to the top band.
  - The date was cut off on the money/stage row, so it moved to the distance row.
  - Cards of one office all read "শিবগঞ্জ পৌরসভায় ধর্মীয় বা …", so each card now has an official
    title line.
  - The list ran under the tray, so the overlay is now a flex column and the list ends above the
    tray.

### Deviations (written into DESIGN "As built")

- **A new tile layer.** The data comes from a new `cards` layer of the tiles API, not from the
  `works` vector tiles. Those carry no money, date or headline. Fetching card details per work would
  tell the server which works are within 1 km, which is finer than z12. The layer exists at z12
  only and holds everything the square has, so a request says no more than a z12 tile does.
- **Direction.** The heading is the **back camera's (−z)**, from alpha, beta and gamma. The live
  map's heading (the top of the phone) points at the sky when the phone is held up. On an iPhone,
  `webkitCompassHeading` is used as given: **to be checked on a real iPhone held upright.**
- **Field of view.** It is assumed (66° on the long side). No web API gives it.
- **The calibration hint shows only on an iPhone**, which is the only phone that reports compass
  accuracy. Android sends no estimate, so it gets no hint.
- **The start card appears on every new visit.** Nothing about the camera is remembered across
  visits.
- **The tray counts `nx`** (works with no pin or line that are not purchases: the live map's "Find
  it" number). Purchases have no site and are not called "exact site not published".
- **The shutter.** Until X4, it opens today's photo form for the nearest exact work within 300 m.
  With none, it is dimmed. "এটাই কি জায়গাটি?" within 25 m is not built (X4).
- **Data scope.** The camera shows the map's default "works now" (open tender, under way,
  overdue). The map's filters are not applied.

### Left

- **The real-phone check** (plan stage 2 gate, owner). Things to check:
  - Android Chrome's `deviceorientationabsolute` with the phone upright;
  - iPhone Safari's `webkitCompassHeading` held upright, and its `requestPermission` from the tap;
  - whether the 66° field of view puts cards on the right buildings;
  - whether the cards shake;
  - battery use.

  Everything above was seen only in headless Chromium with a fake camera and faked sensors.
- **Landscape.** The heading is right (−z does not depend on screen rotation), but the iPhone
  heading adds the screen angle as the live map does. Not tried.
- **X4:**
  - capture from the stream;
  - "Is this the site?";
  - the Find it list (the tray's "তালিকা" could open it instead of the union's sheet);
  - the start card or list could offer "Pin it here" for unplaced works.
- **Wide screens.** `?pane=camera` from a link is the panes' dialog with this view. DESIGN wants the
  camera offered only where a rear camera and an absolute compass exist; nothing on a wide screen
  leads there, and it was not tested there.
- **Offline.** `cards` tiles are not saved by the service worker; offline, the pane says the works
  could not be fetched.
- **Handoff number.** PLAN.md also names `docs/handoff/34-w2-council-schemes.md` (W2, on another
  branch), so two 34s may meet at the merge. Expect doc conflicts in DESIGN/ARCHITECTURE as X3
  warned.

## Check fixes (11 Dec 2026)

The independent check of X2 found two majors and five minors. All seven are fixed, each with a test.
As before, everything ran in headless Chromium with a fake camera and faked sensors; nothing has been
tried on a real phone.

| # | Finding | Fix | Test |
|---|---|---|---|
| 1 | **Major.** The camera, GPS and compass kept running while a story was open over the pane: the pane stays `camera` under the intercepted `/s/<rid>`. | `CameraPane` runs only while `active && usePathname() === '/'` (and the page is visible). It is done in the pane rather than in `Panes` so the fix stays inside `src/components/camera`. Back restarts everything without the start card. New `data-running` attribute. | e2e "a story opened from a card stops…": live tracks, position watches and compass listeners go 1/1/1 → 0/0/0 with the story open, then back to 1/1/1 after Back. The camera is asked for again (2 asks). |
| 2 | **Major.** For a work whose sites fall in two zoom-12 tiles, the distance, direction and shutter work depended on which tile arrived first. | `mergeWorks` in `ar-math.ts` merges copies by record id and concatenates their sites and lines (each kept once) before the nearest point is worked out. The sort also gets a final tie-break by record id, so the order is fixed. The server is unchanged: lines are already whole, and every site within 1 km is in one of the fetched tiles. | Unit: copies in either order give the same nearest site (under 5 m, the C-2716807 case). Each site and line is kept once. |
| 3 | Minor (privacy). Fetching the 1-4 tiles that 1.1 km reached into revealed a band about 1 km wide. | `tileBlock` replaces `tilesAround`. It always fetches the tile the phone is in plus its 8 neighbours: the same nine wherever in the tile it stands. The nine tiles together are at most about 9 × 2.3 KB gzip. Help text (bn/en) reworded: "the square of about 10 km you are in and the squares around it, the same request wherever in that square you stand". | Unit: the same nine for the middle, an edge and a corner of a tile. The nine reach more than 1.1 km beyond the middle tile on every side. e2e: the tiles requested are exactly the 3×3 block(s) of the positions walked, and every tile of the block is requested. |
| 4 | Minor. A card with no room disappeared without being counted, and the faced work could vanish. | `layoutCards` places the faced work first: the nearest within `FACING_DEG` = 8° of straight ahead. Works in view with no room or past the sixth are counted in `hidden`. A new middle pill "এখানে আরও {n}টি" / "{n} more here" sits between the edge counts, and a tap opens the list. | Unit: the check's case (near works clamped at the right edge, a far one at 7.7°): the far card is kept, and placed + hidden = all in view. Six-card cap counted. e2e: a 13-heading sweep checks drawn + left + right + here = every work. Wherever this file's own sums find a work within 7°, a card within 8° is shown. The pill opens the list. |
| 5 | Minor. iPhone and Android headings disagreed in landscape. | `readCompass` (pure, in `ar-math.ts`) takes `webkitCompassHeading` as given, without the screen angle. The back camera does not turn with the screen, and the Android path never used the angle. The live map's `headingFromWebkit` is untouched. | Unit: the same iPhone reading in landscape. An Android absolute event facing 100° gives 100°, the same as an iPhone. A relative event gives null. |
| 6 | Minor. The heading jumped 90° near flat, at the 0.3 threshold. | `cameraHeading` blends the camera's ground direction (−z) with the top's (+y). The top's share is `max(0, 1 − |−z_h| / 0.6)`. Upright the result is exactly the camera's direction, as before. | Unit: sweeps of roll and pitch (alpha 0/77/200, beta −10…90) never move the heading more than 6° per degree of turn. The check's 16°/18° roll case now differs by under 10°. Upright cases unchanged. |
| 7 | Minor. The shutter still offered a work on a rough GPS fix. | The shutter is dimmed when the reason is `gps`, with "আপনার অবস্থান মোটামুটি, তাই কোন কাজের ছবি তা বলা যাচ্ছে না". | e2e: the shutter is a `/contribute/` link at ±8 m, and dimmed (`aria-disabled`, no href, the new label) at ±120 m. |

**Measured** (worktree, 11 Dec 2026):
- Typecheck and lint are clean.
- Unit: 97 files, 1046 tests passed.
- Integration: 23 files, 125 tests passed.
- e2e on the production build, `map-budget`, `camera`, `panes-stories`, `map-journeys` and `live-map`, both projects: 97 passed, 0 failed, 45 skipped. The two new camera tests are phone-only.
- First-load JS of `/`: 168.9 KB, unchanged.
- Camera chunk: 9.7 KB gzip, was 9.4.
- I looked at the screenshots `x2-camera-crowded-phone.png` (heading 10° at the check's spot: the 800 m card straight ahead is now shown, with "এখানে আরও ১টি" between "← ৩টি" and "৭টি →"), `x2-camera-help-bn/en.png` (the new privacy wording fits) and `x2-camera-cards-en.png`.

**Docs:**
- DESIGN "Camera view / As built": the nine tiles, merging, the faced work and the "more here" pill, the heading blend, no screen angle on iPhone, the shutter on a rough position, and stopping under a story.
- DESIGN "The three panes": stopping under a story.
- ARCHITECTURE "The camera view": `usePathname`, `mergeWorks`, `readCompass`, `tileBlock`.

**Still left:**
- The real-phone check. It should now also cover the iPhone in landscape, and whether the cards turn smoothly as a rolled phone is lowered.
- Everything else in "Left" above.
- `StoriesPane` gets `active={pane === 'stories'}` too. It runs no sensors, so nothing there needed fixing.
