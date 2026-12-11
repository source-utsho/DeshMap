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
