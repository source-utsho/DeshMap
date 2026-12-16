## Round 2, X3: the three-pane phone shell and stories (branch `x-phone`)

On a phone, `/` is now three panes: **stories ← live map → camera**. A rail at the foot of the screen
(stories · map · camera) moves between them by tap, arrow keys or a sideways swipe; each pane has its
address (`?pane=stories`, `?pane=camera`) and the phone's Back returns to the map. Each work in the
stories pane opens as a full-screen **story** you tap through (what and where, money, timeline, who,
people's photos, how we know where; the machine-written explanation where one is stored). The camera
pane is a placeholder for X2. The behaviour is in docs/DESIGN.md "The three panes" and "Stories",
each with an "As built" note; the code map is in docs/ARCHITECTURE.md "The three panes and stories".

Worktree `/home/deshloop/work/deshmap/.claude/worktrees/x-phone`, branch `x-phone` (created here from
`main` at `6a336df`; X2 and later phone sessions reuse it). Dev port 3257.

### What was built

- **The rail** (`src/components/shell/PaneRail.tsx`): a server component that `src/app/page.tsx`
  renders with the three addresses (the map's own choices kept, `paneHref`) and hands to `HomeShell`
  as `rail`. It is HTML: plain links that work before any script, so it costs the map route's
  first-load JS nothing. A 48 px bar at the bottom (`.dm-rail`, `--rail-height`); the sheet's peek is
  6rem **plus** the rail; hidden from 1024 px.
- **The panes** (`src/components/shell/Panes.tsx`, loaded on demand by `HomeShell` with
  `next/dynamic`, `ssr: false`): takes the rail's taps, keys (tab list ← → Home End; Ctrl+← →; Esc)
  and sideways swipes that start on the rail, the sheet's handle or an open side pane; slides the side
  panes over the map on the sheet's critically damped spring (finger-following; a quarter screen or a
  400 px/s flick moves one pane); `?pane=` by `history.pushState`/`replaceState`, `popstate` followed;
  the map's controls `inert` while a side pane is open; reduced motion = 120 ms crossfade. Pure rules
  in `src/components/shell/panes.ts` (+ tests). It also fills a ref that the map's `workClick` calls
  first: **on a phone a pin or a line opens the work's story**; wide screens keep the preview.
- **The stories pane** (`src/components/story/StoriesPane.tsx`, `StoryCard.tsx`): the place on the
  map's feed in the sheet's sections and order, as tall cards (two per row from 600 px), from the new
  **`GET /api/stories?place=&filters`** (= `getPlaceFeed(place, { limit: 8 })`, rate bucket
  `feed:ip`), "আরও কাজ" from `/api/feed`. `public/sw.js` now saves `/api/stories` like `/api/feed`.
- **Stories are a route**: `/s/[recordId]` (a page of its own, 404 for an unknown work) and the
  intercepting route `src/app/@story/(.)s/[recordId]` (with `loading.tsx` = `StorySkeleton`) in a new
  `story` slot of the root layout (`src/app/layout.tsx` renders `{story}`); `@story/default.tsx`,
  `@story/page.tsx`, `@story/[...catchAll]/page.tsx` return nothing. `Story.tsx` (server) draws the
  parts with the work page's own components (MiniMap, StoryTimeline, HowWeKnow, AiExplanation,
  PhotoGallery of approved photos only); `StoryViewer.tsx` (client) shows one part at a time: tap the
  right two thirds / left third, "আগের"/"পরের" (44 px; "আগের কাজ"/"পরের কাজ" at either end), ← → Esc,
  swipe sideways = another work, down = close, up = full page; no timer; "পুরো পাতা", follow, share
  at the bottom; the page under it `inert`. Next/previous work walk the list the story was opened from
  (`queue.ts`, sessionStorage); close is Back when opened in the app, the map at the work's place when
  opened from a link. Works change by a React `<ViewTransition>` typed `story-next`/`story-prev`
  (slide), a story fades in/out; reduced motion: fades only. Pure rules in `story-nav.ts`,
  `story-facts.ts` (+ tests).
- **The camera placeholder** (`src/components/camera/CameraPane.tsx`, props `{ active, onList }`):
  "ক্যামেরা দেখা আসছে" and "আজকের তালিকা দেখুন" (the map with the sheet at half). Never asks for the
  camera. **X2 replaces this file set**; if it needs more props (the place, `openStory`), add them where
  `Panes.tsx` renders it.
- **i18n `story`** (bn/en): the rail, the pane, the camera placeholder, the story's parts, buttons,
  money and who words. Not in `CLIENT_NAMESPACES`: the panes' chunk imports both languages, the story
  routes send it with `<ClientMessages>`, the rail is rendered on the server.
- **Shared files changed:** `HomeShell.tsx` (the `rail` prop, `<Panes>`, the story ref in
  `workClick`), `src/app/page.tsx` (the rail), `src/app/layout.tsx` (the slot), `globals.css` (peek +
  rail, panes, story, view transitions), `public/sw.js` (+ its test), `e2e/map-journeys.spec.ts` (the
  pin test: on a phone a pin opens the story).

### How to run and test

```
cd /home/deshloop/work/deshmap/.claude/worktrees/x-phone
set -a; . ~/services/deshmap/deshmap.env; set +a; unset DESHMAP_ORIGIN
pnpm typecheck && pnpm lint && pnpm test
unset DESHMAP_PREVIEW_KEY   # the dev server and the tests then share the throwaway e2e key
E2E_PORT=3257 pnpm test:e2e e2e/panes-stories.spec.ts e2e/map-journeys.spec.ts
E2E_PROD=1 E2E_PORT=3257 pnpm test:e2e e2e/map-budget.spec.ts e2e/panes-stories.spec.ts
```

Screenshots land in `e2e/screenshots/x3-*.png` (not committed): map with the rail, stories, the
story's parts and the camera pane in bn/en × light/dark at 360×740, and the desktop dialogs.

### Measured

- **First-load JS of `/`** (`next start`, every `<script src>` but `noModule`, gzip -9): main before
  **174,022 B** (58 B to spare; the stage-1 note's 200 B had shrunk with r1-fixes). After X3:
  **173,357 B = 169.3 KB in 10 files** on `/`, `/?place=U-153` and `/?place=U-153&pane=stories`:
  **723 B to spare**. `map-budget.spec.ts` (E2E_PROD) passes and logs 169.3 KB. HTML of `/`
  32.7 → 34.0 KB gzip (the rail). On the way: importing a plain function from a `'use client'`
  module into the server `Story.tsx` cost +113 B on `/` (and would not have worked: it becomes a
  client reference); pure helpers now live in `story-nav.ts`. The root layout's slot alone: +0 B.
  Turbopack's grouping moved the total down by one file once `HomeShell` changed; it can move a few
  hundred bytes either way with the next change: measure (ARCHITECTURE "Performance budget").
- **Unit:** `pnpm test` 94 files, 989 tests (new: `panes.test.ts`, `story-nav.test.ts`,
  `story-facts.test.ts`, `queue.test.ts`, one case in `sw.test.ts`). `pnpm typecheck`, `pnpm lint` clean.
- **e2e, dev server on 3257, the full suite (526 tests, both projects):** 434 passed, 7 failed, 85
  skipped (26.2 min). The 7: five `sheet.spec.ts` tests that measured the old 96 px peek (now 96 + 48
  for the rail; the constant and one drag start that began on the rail are updated), my own slide
  test under load (frames too far apart to catch one mid-way; it now checks the spring's start and
  rest, and any frame caught in between), and `feed.spec.ts` "show more … last page" on desktop
  (a 1.5 min timeout under load; passed on its rerun). Rerun of `sheet`, `panes-stories`, `feed` on
  both projects: 57 passed, 1 failed (the drag start, then fixed: `sheet.spec.ts` 8/8 on the phone).
  `live-map`, `nearme-journey`, `map-journeys`, `home`, `offline*` passed in the full run.
- **e2e, `E2E_PROD=1` on 3257:** `map-budget`, `panes-stories`, `map-journeys`, `live-map`,
  `nearme-journey`, `sheet`, `home`, `offline`, `offline-saved`, `work-page`: **166 passed, 0 failed**,
  36 skipped (phone-only / desktop-only), 7.7 min.
- **`e2e/panes-stories.spec.ts`** (16 runs: 11 phone tests, 4 screenshot runs, 1 desktop test; phone 360×740): the rail's links in the HTML,
  taps, one history entry, Back; an address with a pane; swipes on the rail (the pane at the
  finger's place mid-swipe), on the list, from the sheet's handle (the sheet does not move), a short
  swipe stays, a swipe on the map pans it; the spring's start and rest; keys; reduced motion (no
  transform, 0.12 s crossfade, a swipe still changes the pane); story tap-through (tap zones, buttons,
  keys, no timer for 2.5 s, next work past the last part, Back to the list); swipes on a story
  (sideways works, down closes, up opens `/w/<id>`); the next work's view transition carries the type
  `story-next`; reduced-motion part fade 0.12 s; a story as its own page (h1, close to the map, 404);
  desktop dialogs and Esc; screenshots bn/en × light/dark.
- **Screenshots I looked at:** `x3-{map,stories,story-what,story-money,story-timeline,story-who,camera}`
  in bn light, bn dark, en light, en dark, and `x3-desktop-story.png`. Found and fixed from them: the
  "full page" button wrapped onto two lines (now no wrap, follow takes the rest), the top line
  repeated the part's heading (now only "অংশ ২/৫"), "DeshMap" in a Bangla sentence (now "রেকর্ডে …").
- `pnpm test:int` was not run: nothing in the data layer changed (`/api/stories` is `getPlaceFeed`).

### Deviations (written into DESIGN.md "As built")

- **The rail is a bar at the foot of the screen, not a row inside the sheet's header**: a Bangla
  place line that wraps pushed it out of the peek. At the peek stop it is the peek's bottom edge.
- **Tabs carry a short word beside the icon** (three bare icons did not explain themselves).
- **Side panes slide over the map; the map does not move** (moving MapLibre's canvas would redraw it
  and fight the live map's frame loop).
- **A work card in the sheet still opens the full page on a phone** (round 1's way back is built
  around it); pins and lines open stories, and the stories pane's cards do.
- **No shared-element morph card → story**: React refuses two `<ViewTransition>`s of one name on the
  screen, and the card stays mounted under the story so the list keeps its scroll. The story fades.
- **Vertical swipes on a story work only on a part that fits the screen**; a longer part scrolls
  (the browser takes vertical movement where anything scrolls), and close/full page are then the
  buttons and Back.
- **Wide screens:** nothing leads to `?pane=stories` yet (the rail is hidden); from a link it is a
  dialog over the map.
- The two 120 ms fades under reduced motion live in `@layer base` in `globals.css`: the global
  reduced-motion rule is a layered `!important`, which outranks any unlayered one.

### Left

- **Merging:** another session has uncommitted changes on `main`'s working tree in
  `docs/DESIGN.md`, `docs/ARCHITECTURE.md` and e2e files (seen 11 Dec, about 12:40). This branch
  edits the same docs (new "As built" blocks, a module-map row, a budget paragraph): expect textual
  conflicts there, none in code.

- **X2:** the camera pane (replace `src/components/camera`), and its check on a real phone.
- **Not tried on a real phone:** swipes, the spring, the rail under a home indicator, iPhone Safari's
  own edge-swipe Back beside the panes. Everything here is Chromium with CDP touch events.
- **A sheet card → story on a phone**, if the owner wants "tap anything: a story" there too: intercept
  `a[href^="/w/"]` in the sheet in `Panes.tsx` (no first-load bytes) and teach the way-back memory.
- **Focus on close** goes to the page, not back to the card that opened the story.
- **A story opened from search, a place page or the work page** does not exist yet (only the stories
  pane and pins open stories); the route works from any soft navigation to `/s/<id>`.

## After the independent check (11 Dec 2026)

The check of X3 found 2 major and 7 minor problems. All nine are dealt with on `x-phone` in the commit
that adds this section; the docs say the same ("After the X3 check" in DESIGN.md "Stories", "Landmarks
and focus" in "The three panes", and a paragraph in ARCHITECTURE.md "The three panes and stories").
Not merged, not deployed. Dev port 3257; the server I started is stopped.

### Per finding

1. **Major: swipes and taps lost during a view transition — fixed.** Three windows lost them, not one:
   (a) while a story fades in or a work slides in, the story's elements are only pictures and the
   finger lands on `<body>` or on the card under the story (whose click then opened *that* card's
   story); (b) while the next work is fetched, its `loading.tsx` skeleton stands in and no viewer is
   mounted; (c) React runs a new story's passive effects (its listeners, the page's `inert`) only after
   its view transition ends. Now: `::view-transition { pointer-events: none }` and `touch-action: none`
   on the root during a transition (globals.css); a story's taps and swipes are read by document
   listeners that stay for the page's life (`installFinger`, `StoryViewer.tsx`), counting a press over
   the stage in all three windows and eating its click; listeners and `inert` are set in the layout
   phase; a swipe made before the next work arrives goes on from it (`storyGoingTo`/`setStoryGoingTo`,
   `queue.ts`). Tests: `panes-stories` "swipes on a story" is strict again (no waits: a swipe at once
   while the story fades in, again while the next slides in, then two in a row = two works on, four
   back), and two new tests slow every animation tenfold (CDP `Animation.setPlaybackRate`) and make a
   swipe and a tap while `:active-view-transition` holds: the swipe changes the work, the tap moves to
   part 2 and does not open the card under the story. Before the fix the strict test failed 4 of 4 on
   the production build (instrumented: `pointerup` on `BODY`/`SPAN` with the story absent); after it
   4 of 4 and the slowed ones 3 of 3 each.
2. **Major: "how we know where" empty for half the works — fixed.** `HowWeKnow` takes `fallback` lines
   and `titled={false}` (the part's own heading is not repeated); `whereFallback` (`story-facts.ts`)
   gives the small map's honest sentence ("ঠিক কোন জায়গায় কাজ, তা প্রকাশিত হয়নি। কাজটি শিবগঞ্জ
   উপজেলার কোথাও।"), or with nothing drawn why not, the printed district and the place as written.
   For that, `caption` moved out of `MiniMap.tsx` into `src/components/work/minimap.ts` as `mapCaption`
   and `unplacedSentence` (pure, tested; MiniMap renders exactly what it did; the work page does not
   pass `fallback`, its caption is just above). Measured as the check did (U-166, U-339, U-153, the
   `/api/stories` ids, `/s/<id>` HTML): **136 stories, 0 without `how-we-know`, 67 using the fallback**
   (the check's 67 empty). e2e: 24 stories of two places each have it.
3. **Minor: swipe up/down never worked on part 1 or the timeline — fixed (owner may still rule).** On a
   part that scrolls, a pull down while already at its top closes the story, a push up while already
   at its foot opens the full page; a movement that scrolled the part is only a scroll. Read from the
   touch events (the browser has taken the pointer by then): `edgeSwipe` (`story-nav.ts`, tested).
   e2e at 360×560: part 1 scrolls on a push, closes on a pull at its top, opens `/w/<id>` on a push
   at its foot.
4. **Minor: the list lost its place after full page, Back, Back — fixed.**
   `src/components/story/place-feed.ts` keeps the pane's feed, "more" pages and scroll in module
   state for the page's life (30 minutes); `StoriesPane` restores them before the first paint and does
   not refetch. e2e: scrolled to 900, opened a card, full page, Back, Back: the same `scrollTop` (±4 px)
   and the card in view.
5. **Minor: the last part's note wrapped onto four lines — fixed.** It is `sr-only` (still
   `aria-live`); a spacer keeps the buttons apart. e2e: the last part's `clientHeight` equals the first's.
6. **Minor: accessibility — fixed.** The tab list is inside `<nav aria-label>`; the side panes are
   `role=tabpanel` (ids `pane-stories`/`pane-camera`, tabs `rail-tab-*` with `aria-controls`) inside a
   named `role=region`; focus goes to the pane reached by a swipe / Esc / Ctrl+arrow / a button in the
   pane left behind (to the map's tab when back on the map; a tap on the rail keeps it on the tab;
   never on the first map of a visit); closing a story gives the focus to the card of the work last
   shown (`data-story-card`), else to the opener; on a wide screen `?pane=stories` is `role=dialog
   aria-modal=true`, takes the focus, and the map under it is inert. axe-core 4.14.1 (wcag2a/aa,
   wcag21aa, best-practice) on the production build, 360×740: map, stories pane, story, camera pane:
   **no violations** (was `region` on the rail, then on the panels). e2e checks the nav, roles, focus
   after a swipe and after "back", focus after close, and the desktop dialog's role and focus.
7. **Minor: the full official title pushed part 1 down — fixed.** `StoryOriginalTitle.tsx` (client):
   clamped to three lines, "পুরো শিরোনাম" / "Full title" (and back) only when it overflows (measured),
   `aria-expanded`; its tap does not move the story. Screenshot `x3-story-long-title.png` (Shibganj's
   18-site road tender): title in three lines, the map in the first screen.
8. **Minor: a pin's story had no list — fixed.** `Panes.openStory` for a pin sets `[recordId]`, then the
   place's feed (the pane's kept copy, else `/api/stories`) as `queueAround(feedOrder(feed), id)`; the
   open story subscribes (`subscribeQueue`) and its buttons and swipes follow. e2e (map-journeys pin
   test): the list arrives, "পরের কাজ" opens the next work, "আগের কাজ" returns.
9. **Minor: wording — partly.** "ক্যামেরা দেখা আসছে" is now "ক্যামেরায় দেখা শিগগিরই আসছে" (screenshot
   checked). **For the owner:** whether "গল্প" (story) suits public records on the rail and the pane
   (set in stage 0; unchanged). Office names in English inside Bangla are the work page's (not X3's).

### Measured

- `pnpm typecheck`, `pnpm lint` clean; `pnpm test` **95 files, 1004 tests** (new: `place-feed.test.ts`;
  cases in `story-nav`, `story-facts`, `queue`, `minimap` tests).
- **First-load JS of `/`**: `map-budget.spec` logs **169.3 KB** in 10 files, as before the fixes (all of
  the new code is in the panes' and the story's own chunks). HTML of `/` 33.9 KB gzip.
- **e2e, `E2E_PROD=1` on 3257 (both projects)**: `panes-stories`, `map-budget`, `map-journeys`: 48 passed,
  26 skipped; `sheet`, `home`, `work-page`, `offline`, `offline-saved`, `live-map`, `nearme-journey`,
  `feed`: 158 passed, 20 skipped; final build after the last change: `panes-stories`, `map-budget`,
  `map-journeys`, `sheet`, `home`, `work-page`: 108 passed, 1 failed, 37 skipped. The one failure was
  `map-journeys` "filters live in the address" on the phone (the address had not got `stage=completed`
  yet under three workers); it passed 3 of 3 alone and in the earlier full run.
- Screenshots looked at: story where part bn dark / en light (the sentence under the badge), part 1
  with a clamped title, the camera placeholder, the desktop stories dialog.

### Left

- The desktop `?pane=stories` dialog shows the accent focus ring round its edge when it opens from an
  address (programmatic focus with no pointer before it counts as keyboard focus in Chromium).
- Real-phone check of all of the above (Chromium with CDP touch only), in particular the pull-to-close
  at the top of a scrolling part on iPhone Safari, where the page's own rubber band may compete.
- The owner's word on "গল্প".

## After the second check (11 Dec 2026)

The second independent check of X3 found 2 major and 4 minor problems. All six are dealt with on
`x-phone` in the commit that adds this section (on top of e8a2ed8); not merged, not deployed. Docs:
DESIGN.md "After the second X3 check" (in "Stories"), the card in "As built", "Landmarks and focus";
ARCHITECTURE.md a paragraph after "After the X3 check". Dev port 3257; every server I started is
stopped.

### Per finding

1. **Major: a scroll on a long part was lost if it began while a story faded in or the next work slid
   in: fixed.** The finger lands on `<body>` then (`touch-action: none` during a transition), where
   nothing scrolls. `installFinger` (`StoryViewer.tsx`) now also reads `pointermove`: once the finger
   has gone vertical (`heldAxis`) it scrolls the current part with it (`dragScrollTop`; rebased when
   the next work arrives under the finger) and lets it run on after the lift (`releaseVelocity`,
   `flingStep`); a movement that scrolled is never a swipe, and a pull at the top / push at the foot
   still closes / opens the page. All four rules are pure and tested (`story-nav.test.ts`). While
   repeating the new test I found and fixed a fling bug: a frame's time can be before the lift, the
   elapsed time came out negative and the fling threw the part back to its top (1 of ~20 runs under
   three workers); the fling now uses `performance.now()` and `flingStep` ignores a negative or NaN
   step (tested). Tests: the old test "a part longer than the screen…" now waits for the fade to end
   (it tests the browser's own scroll), and a new one slows every animation tenfold and pushes up
   during the fade-in (part 1 scrolls), again during the next work's slide (that work's part 1
   scrolls), then pulls down during a slide (the story closes), asserting each finger came down while
   `:active-view-transition` held. It drives every swipe through one CDP session: detaching a session
   resets the animations' playback rate, which made the first version miss the slide. **Without the
   fix it failed 3 of 3** (the same build with the `pointermove` listener disabled); with it, on the
   final build, 12 of 12 under three workers, 8 of 8 alone (with the old test), and in the full run.
2. **Major: stories-pane cards with the same headline could not be told apart: fixed.** `StoryCard`
   shows the official title muted under the headline, two lines (`cardTitleLine`, as the work card;
   not when it equals the headline), and it is part of the link's name. e2e (U-153, Savar): every
   repeated headline's cards all show a title and the titles differ; each title is in the link's name
   and at most two lines. Screenshots `x3b-direct-U-153.png`, `x3-desktop-stories.png` looked at.
3. **Minor: the "how we know where" fallback said where, not how: fixed in the story.**
   `whereBasis` (`story-facts.ts`, tested) gives one sentence per way the area was read, from
   `work_place.evidence` (meanings from the warehouse's reading chain, `build/work_location.py`, and
   DeshMap's own etl): text, the office's own district in the text, the lot box, a road ID (with its
   code only when the build kept it: for evidence `road_code` it keeps none), a council's website, and
   said as the office's place, not the work's: the office (`office_upazila`, `office_thana`,
   `relief_office_*`) or where nearly all its placed works are (`office_territory*`). Codes whose plain
   meaning I could not be sure of get no sentence (`project_greater_district`, `project_hill_tracts`,
   `project_division`, `union_converted_to_pourashava`, `office_district_road_name` and any unknown
   one). Several places read one way are one sentence ("ক ও খ উপজেলার নাম…"). Words in
   `story.where.basis.*` (story namespace, to keep out of L's `how.ts`; L or the work-page owner may
   move them to `loc` for the work page, which still has the gap). Measured as the check did (U-166,
   U-339, U-153, every `/api/stories` id, `/s/<id>` HTML): **136 stories, 0 empty, 67 on the
   fallback, 67 of them now say how** (text 35, road ID 11, website 7, office's district 6, lot 5,
   office territory 3). e2e asserts more than half of the fallback stories of two places say how.
4. **Minor: the accent ring framed the whole pane after a swipe or on `?pane=stories`: fixed.**
   `Panes.tsx` sets `data-keyed` on `<html>` on a key and clears it on a pointer; the ring of
   `.dm-pane` and `.dm-rail-tab` shows only with it (globals.css). This also removes the ring on the
   desktop dialog opened from an address (my earlier "Left" item). e2e: after a rail swipe the focused
   pane's `outline-style` is `none`; after Ctrl+arrows the focused tab and pane show `solid`.
   Screenshots `x3b-swipe-stories.png`, `x3b-direct-U-153.png`, `x3-desktop-stories.png`: no frame.
5. **Minor: Esc on the wide-screen stories dialog left the focus on `<body>`: fixed.** Back on the
   map with the focus lost, `mapFocus` gives it to the map's tab when the rail is shown, else to the
   sheet's heading (`place-title`, or the country's). e2e (desktop): after Esc, `place-title` is focused.
6. **Minor: "শিগগিরই" twice on the camera placeholder: fixed** ("ফোনের ক্যামেরা ধরলেই কাছের সরকারি
   কাজগুলো পর্দায় ভেসে উঠবে। ততক্ষণ আজকের তালিকা দেখুন।", screenshot checked). "গল্প" still waits
   for the owner.

### Measured

- `pnpm typecheck`, `pnpm lint` clean; `pnpm test` **95 files, 1014 tests** (new cases in
  `story-nav.test.ts`, `story-facts.test.ts`).
- e2e, `E2E_PROD=1` on 3257, both projects, final build: `panes-stories`, `map-budget`,
  `map-journeys`, `sheet`, `home`, `work-page`: **111 passed, 39 skipped, 0 failed**. First-load JS of
  `/` **169.3 KB** in 10 files (unchanged; `map-budget` passes).
- Not run: `pnpm test:int` (no data-layer change), the `offline`/`live-map`/`feed` suites (untouched).

### Known flake, not new

Under three workers on the throttled phone profile, the strict "swipes on a story" test sometimes
fails on a console exception, "Transition was aborted because of timeout in DOM update": React's view
transition update waits for a pending navigation, and Chromium gives up after 4 s; the DOM still
updates, only the slide is skipped. I saw it 4 times in about 36 runs of my build and once in 12 runs
of e8a2ed8 (built and run for comparison), so it predates these fixes. Not fixed; it passed 8 of 8 alone.

### Left

- The work page's "how we know where" for areas (same gap; `whereBasis` can move to `loc`).
- Real-phone check (Chromium CDP touch only), especially the story's own scroll and fling during a
  transition, and pull-to-close in iPhone Safari.
- The view-transition timeout flake above.
- The owner's word on "গল্প". Doc conflicts are still to be expected when `x-phone` is merged.
