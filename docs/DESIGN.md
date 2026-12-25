# DeshMap — design

## Character

Calm, exact, generous. It should feel like a beautifully printed survey map that happens to be alive —
not a dashboard, not a government portal, not a startup landing page. The map is the page; everything
else is paper laid on top of it. Confidence comes from restraint: few colours, real typography, honest
labels, movement that explains where things came from.

Three tests for every screen: *Can my uncle in Kapasia read it?* (plain Bangla, big enough, no jargon) ·
*Does it say how sure it is?* (precision badge, source, synced time) · *Is one thing clearly the most
important?*

## Layout

- **Phone (default):** full-bleed map. A **sheet** rises from the bottom with three stops — peek (place
  name + one-line summary, ~96 px), half (feed), full (page). Drag handle, momentum, snaps; the map
  stays interactive above it and pads its centre to the visible area. Top: a floating search pill and
  a round "near me" button; bottom-right above the sheet: layers/filter button. Nothing else floats.
- **Wide (≥ 1024 px):** the sheet becomes a 420 px left panel; the map takes the rest.
- Pages (`/w/…`, `/place/…`) opened from the map render inside the sheet/panel with a shared-element
  transition from the card; opened directly they are full pages with a small map at the top.
  **As built (review round 1, 9 Dec 2026): not yet.** A card opens the full page (in the page frame,
  with the server-drawn mini-map, not the live map). To make the way back cheap instead: "back to the
  map" opens the map as the visitor left it in this visit (else the page's own place, else the last
  place), and both it and the browser's Back put the sheet back at its stop and the feed at its scroll
  position, with the pages already loaded (`src/lib/map/map-return.ts`,
  `src/components/feed/kept-pages.ts`; sessionStorage, this visit only). The country view opens at
  peek (the whole country on the map); its line points at the round near-me button by its icon and
  place ("ওপরে ডানের গোল বোতাম চাপুন, বা খুঁজুন").
- Touch targets ≥ 44 px. One primary action per view.

## Type

- Bangla: **Noto Sans Bengali** (UI and body), weights 400/500/600/700. Latin: **Inter**. Numerals
  follow the language (Bangla digits in `bn`). Mono for IDs: **IBM Plex Mono**.
- Bangla needs air: body 16/26, small 14/22, card headline 17/26 weight 600, page headline 24/34
  weight 700. Never set Bangla below 13 px or with negative letter-spacing. Never truncate a headline
  mid-conjunct — clamp by lines.
- Money is the loudest number on a card: `৳ ২.৩ কোটি` — symbol, value, unit; unit in a lighter weight.

## Colour

Tokens in `src/app/globals.css` as CSS variables with light and dark values, exposed to Tailwind via
`@theme inline`. Light is the default; dark follows the device.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#fbfaf7` | `#0e1512` | page, sheet |
| `--surface` | `#ffffff` | `#141d19` | cards |
| `--surface-2` | `#f2f0ea` | `#1b2621` | wells, chips |
| `--line` | `#e4e0d6` | `#26332d` | hairlines |
| `--fg` | `#14201b` | `#eef3ef` | text |
| `--muted` | `#55635c` | `#a3b2aa` | secondary text |
| `--accent` | `#0a6b4f` | `#4fd1a5` | links, primary action, selection |
| `--accent-soft` | `#e3f2ec` | `#12392d` | selected place fill, soft buttons |
| `--river` | `#1f6f8b` | `#6cc4e0` | water on the map, informational |

Stage colours (the only saturated colours in the product; each also has a shape/icon so colour is never
the only signal). "Completion not published" is a work under way past its planned finish that no
status source speaks for (docs/DATA.md "Stage and overdue"): a quiet slate, not a warning colour:

| Stage | Token | Light | Dark | Icon idea |
|---|---|---|---|---|
| planned | `--st-planned` | `#6b5fb5` | `#a99cf0` | dashed circle |
| tender open | `--st-open` | `#c77700` | `#f2b24a` | megaphone / open door |
| tender closed | `--st-closed` | `#8a7a55` | `#c9b98f` | hourglass |
| under way | `--st-underway` | `#1a73c9` | `#6fb1f5` | crane / progress |
| completed | `--st-done` | `#1f8a4c` | `#62cf8d` | check |
| overdue | `--st-overdue` | `#c2410c` | `#f08a5d` | clock-alert |
| completion not published | `--st-unpublished` | `#5d6f86` | `#94a7bf` | circle-question |
| cancelled | `--st-cancelled` | `#7b8580` | `#8e9993` | slash |

Choropleth: a single-hue 5-step ramp from `--surface-2` to `--accent` (quantile breaks, legend always
visible, "no data" hatched — not white). Check contrast AA for every text/background pair in both themes.
As built (`src/lib/map/choropleth.ts`): the steps are interpolated in OKLab; the lightest step means
**none** (zero is a class of its own) and is never given to a place with works, because it is almost
the paper's colour — the positive values make up to four equal-count classes on the other four steps.
The fill is laid at 78% (light) / 70% (dark) over the paper and fades to a third from zoom 10 to 14,
where pins, roads and the basemap's names are what a person reads.

## The map

- Basemap restyled to recede: paper-coloured land, soft river blue, roads as thin warm greys, labels in
  Bangla (`name:bn`, then `name` when it is in Bengali script, then `name:en` — never a third script
  such as Hindi or Burmese). In English: `name:en`, falling back to `name`. No POI clutter below zoom 14.
  Minor roads and paths appear from zoom 11, and the main roads below the highways fade in from 9.5
  to 11.5, so at the district and upazila zooms the place outlines (a darker ink on a paper casing
  from zoom 8.5) are what reads (review round 3). From the union tier, where road lines and pins are
  drawn, the legend adds a key: "Line: road work · Dot: work at a known spot (colour = stage)".
- Our data is the only strong ink. Selected place: 3 px accent outline on a 6 px casing + soft accent
  fill (2 px was hard to find among dark upazilas on a desktop; review round 2); unselected places:
  hairline boundaries. Layer order, bottom up: shading, outlines, the selected outline, road
  lines, chips, pins (review round 5: the outline and the roads struck through the neighbours'
  "কাজ"); the basemap's names above the chips; the selected place's chip on top.
- A tap chooses (review round 2, `src/lib/map/tap.ts`): a pin or road within 10 px, the nearest;
  else a chip exactly under the finger; else the place under the finger; only over the sea or the
  border the nearest chip. The selected place's own chip never takes a tap (it hid the place
  beneath it). A chosen upazila is framed inside the upazila zoom tier (below 10) on every
  screen, so it is shaded by its own count: most of its works are known only as "somewhere in
  this upazila" and count in none of its unions.
- P1 pins: 28 px circle in the stage colour with the work-type glyph, white ring, small shadow. P2 road
  lines: 4 px stage colour, dashed (two widths on, one off), over a continuous white casing: a solid
  blue "under way" line read as a river (review round 4); the legend's swatch is dashed the same. A
  road DeshMap found only by its name in the title (basis `named`, docs/LOCATE.md method 9) is drawn
  lighter: the same colour and dashes, about two-thirds the width (`ROAD_WIDTHS` in
  `src/lib/map/data-layers.ts`), and the key and the mini-map say so. P3–P5: **no marker** — a count chip sits at the place's
  label point ("৪২টি কাজ") and the place is shaded.
- Precision is drawn, not only written: exact = solid pin; road = line; area = shaded with a dashed
  outline and the words "somewhere in this …".
- Camera moves are eased and short (≤ 700 ms), never bounce, and respect reduced-motion (jump instead).

As built (map session):
- Chips: a pill (`--surface`, hairline border) with 13 px semibold words, drawn **under** the basemap's
  names, so a town keeps its name and chips take the remaining room (larger classes first). A chip
  never moves sideways off its place: a district's chip stands exactly on its label point; a
  division's may step 1.6 lines up or down (a division is a fifth of the country on a phone) and an
  upazila's or union's half a line, so a chip and its town's name can both be read. Where there is no
  room a chip gives way and the shading and the legend still tell (review round 1: chips moved
  sideways stood on the neighbour, some over India, and a tap there chose the wrong place; checked
  by `e2e/map-journeys.spec.ts` "every number stands on its own place"). On a phone's country view
  five of the eight division chips fit beside the capitals' names. In English a count past a thousand is "9.6k works". The **selected place's** chip is accent with
  `--on-accent` words, on top of everything, at every zoom (also when the map shows its unions): it
  carries the sheet's own number. Pins draw on top of everything at overlap ("hiding one would hide a
  work"), ordered open tender > overdue > under way > the rest; from zoom 10 at half size, full 28 px
  from 13. On the dark map the pin's ring and glyph are `--bg` (the stage colours are light there).
- **No number is shown cut** (review round 4): MapLibre places a chip while its anchor is inside the
  tiles, and the edge of the screen then cut it; reading left to right, "৬১টি কাজ" cut at the left
  read "১টি কাজ". When the map comes to rest, a chip whose words the edge, the sheet, the search pill,
  the near-me or layers button, the legend or the attribution would cut is hidden (opacity 0 by
  feature-state; it keeps its room, so the others do not move, and takes no tap):
  `src/lib/map/chip-edge.ts`, `hideCutChips` in `data-layers.ts`; the controls are found by
  `MAP_OVERLAY_SELECTOR` (their class names, and `data-map-overlay` on the legend). Review round 5:
  not only at rest but a few times a second while the map draws (`atMostEvery(150 ms)` on
  `render`), so a slow phone loading its tiles, or a pan, does not show a cut number for seconds. The pill's padding beside the words may be cut. Still open: the darkest place
  (Dhaka division on a phone's country view) gives way to the capitals' names and has no chip.
- Legend: one small card at the bottom left above the sheet (bottom left of the map on wide screens):
  what is counted and by which tier ("এখনকার কাজ · উপজেলা অনুযায়ী"), the colour bar between its two
  ends, and the hatched "no data" / "population not known". A tap opens the layers panel. A place the
  camera frames is kept clear of it.
- Layers and filters open as a panel (a sheet from the bottom on phones, a card by the layers button on
  wide screens): metric (segmented), stage and work-type toggles with their icons, two-thumb sliders for
  the fiscal year and the value. Choices apply after a short pause; a dot on the layers button says
  filters are on. The metric switches at once (the tiles hold every metric's shading).
- The place picker is a list in the same panel: division › district › upazila, each with "all of …",
  and a search button first. After "near me", the chosen place's sheet starts with a compact card: the
  union the visitor seems to be in, "only its works" and "not the right place?" in one row, and a
  caption that the position stayed on this device. Below it the place's summary is two quiet lines
  (value, per person; the counts are the feed's section headings right below) and one row of fixed
  height: "place page", follow, share (an icon). Measured at 360×740 after near me: the first card's
  top at 483 px at the full stop (was ~728), its value in sight.
  Review round 2: the sheet no longer repeats the header's parent in a trail of its own: the
  header's second line is the place above as a link (one tap up), then what is true now, and it
  wraps rather than being cut; the "map and list count the same works" line moved to the layers
  panel; the privacy caption is one short line. The legend writes "2.5k" in English, as the chips;
  the attribution's Bangla is 13 px.
- A tapped place's name is in the sheet's header at once (from the tile) while its feed loads.
- Keyboard: a "skip the list, go to the map" link follows the layers button (the feed never ends).
  A control that goes with what it changed never leaves focus on `<body>`: "আরও দেখুন" and "আবার
  চেষ্টা করুন" hand it to the first new card or to "try again" (`handFocus`, rounds 5-6); a change
  of the sheet's view under the keyboard ("শুধু সেখানকার কাজ", the place's close button) hands it to
  the new sheet's heading, which also tells a screen reader where it is (`SheetFocus`, round 6;
  not after a tap on the map, where focus is not lost).
- Ways off the map (integration): the country sheet has a quiet row under its two big buttons — the
  following bell (once anything is followed), "দেশম্যাপ সম্পর্কে", "খোলা তথ্য" — because what comes
  after the national feed is never reached; the header keeps its one-line title. A place's header
  shows the bell beside the close button.

## Round 2: the phone app (plan of 10 Dec 2026)

The owner asked for an app in the spirit of a camera-first phone app: a live map that moves with you,
the camera one swipe away, the feed as full-screen stories. The sections below say how it looks and
behaves. They are the brief for the round-2 sessions (live 3255, camera 3256, shell/story 3257,
capture 3258) and are kept current by them ("as built" notes, as in round 1). Built so far: the
**live map** (X1, 10 Dec 2026; "As built" at the end of its section), the **three panes** and the
**stories** (X3, 11 Dec 2026; "As built" in each section) and the **camera view** (X2, 11 Dec 2026;
"As built" at the end of its section). Capture and Find it (X4) are not built yet.

Everything above still holds: the same tokens (no new colours: the user's position is `--river`, the
informational colour, so it never reads as a stage), Noto Sans Bengali and Inter, Bangla first with
English a full translation, touch targets of at least 44 px, one primary action per view, motion off
under `prefers-reduced-motion`, nothing loops. The look is our own printed-survey-map character, not
a copy of any app: paper surfaces, hairlines, stage colours only on data.

### Saying how sure a position is (all panes)

- **Works.** P1 is a pin, P2 a line, P3-P5 a shaded place with its chip and "এই ইউনিয়নের কোথাও /
  Somewhere in this union", as now (docs/DATA.md §5). A position never becomes more exact on a
  phone: a P3-P6 work is never a point, a card or an arrow anywhere in round 2.
- **How DeshMap knows** (docs/LOCATE.md "Badges and words"): a pin from typed coordinates keeps the
  solid white ring; a pin **matched** to an institution in an open map has a **dotted** ring (same
  white, 2 px dashes, 2 px gaps; built by L2: `src/lib/map/images.ts` paints `dm-pin:…:dot` for a
  feature whose tiles' `bs` is `matched` or `agent`, `src/lib/map/data-layers.ts` `DOTTED_BASES`);
  an agent's pick the same dotted ring; a site **confirmed** by
  visitors gets a small check on the ring. The second line of the precision badge says which ("…
  খোলা মানচিত্রে মেলানো", "… ২ জন নিশ্চিত করেছেন"). A road **stretch** is the P2 dashed line drawn only
  over the stretch, with the whole road as a hairline in the stage colour at 35% when it is drawn.
- **The visitor's position.** A 16 px dot in `--river` with a 3 px ring (`--surface`; `--bg` on the
  dark map) and the accuracy as a halo of true size on the map (`--river` at 12%, at least the dot).
  Accuracy worse than 100 m: the dot is a hollow ring and the words "আপনার অবস্থান মোটামুটি (± ১৫০
  মিটার)" / "Your position is rough (± 150 m)" sit under the search pill. The dot is never a pin (no
  glyph, never 28 px, never a stage colour).
- **Distances** are always said as approximate and rounded: "প্রায় ৮০ মিটার" / "about 80 m" — to 10 m
  under 100 m, to 50 m under 1 km, then to 0.1 km; under 20 m "খুব কাছে" / "very near". Never
  decimals of a metre, never "you are at the site". Phone GPS is off by 5-15 m and the compass by
  5-15°, and the words say so where a person asks ("কেন প্রায়?" / "Why 'about'?" in the camera's help).
- **Privacy, said once where it matters:** "আপনার অবস্থান এই ফোনেই থাকে" / "Your position stays on this
  phone" the first time the live map follows, in the camera's start card and in the capture flow
  before anything is sent. A position leaves the phone only with "এখানেই পিন দিন" (Capture).

### The place hint (card PH, 17 Dec 2026)

For a work whose title names an institution that an open list may hold (LOCATE tier C), the work
page shows, under the mini-map, a quiet block on `--surface-2` (no stage colour): "শিরোনামে যে জায়গার
নাম আছে / The place the title names", then "The work's title names “…”." and either "This may be
it:" (one place), "It may be one of these N:" (2-3, best name first) or "N places with a similar
name; there is no telling which" (more than 3: no list). Each place: its own name, "union, upazila"
in `--muted`, then one of "মানচিত্রে দেখুন / Show on map", "Outside this small map", "Its position is
not shown yet" (LGED survey, licence open) or a link to another work with a pin there. The block
always ends "Nobody has checked this, so the work is not placed there", and a link to the existing
pin contribution ("Know where the work is? Show us"). Never the words candidate, tier, gazetteer.

**The place marker.** "Show on map" reloads the page with `?place=<id>` (no JavaScript) and the
mini-map draws the place as a **14 px hollow diamond** (2 px `--fg` border, `--surface` fill) with
its name beside it in `--fg` on the paper halo: no glyph, no stage colour, no white ring, never 28 px,
so it cannot be read as a work pin. The work's shading, badge and caption do not change; an
OpenStreetMap place adds "◇ Place position: © OpenStreetMap contributors" under the caption. An id
that no longer exists (lists reload) draws nothing. The story sheet shows one line ("The title names
“…”. A place on an open list may be it: see the work's page").

### The three panes

- `/` becomes three panes side by side: **stories** (left) ← **live map** (centre, the first screen)
  → **camera** (right). The live map is today's map route (sheet, search pill, layers) plus the live
  layer; the other two load on demand (the map route's 170 KB stays the budget).
- **Moving between panes.** A rail at the bottom edge of the sheet's peek holds three 44 px icon
  buttons (stories · map · camera; labels for screen readers, the current one `aria-current`, the
  accent underline). A horizontal swipe that **starts on the rail or on the sheet's handle**, or
  anywhere on the stories list or the camera, moves to the next pane, following the finger and
  snapping (critically damped, ~280 ms); a swipe on the map always pans the map. No pane listens at
  the screen's edges (the phone's own back gesture lives there). Keyboard: the rail is a tab list;
  Ctrl+← / Ctrl+→ move between panes.
- **History.** Opening the stories or the camera pushes one entry (`/?pane=stories`,
  `/?pane=camera`), so the phone's Back returns to the map; Back on the map leaves as before. The
  pane, like the place, is part of the address.
- **Reduced motion:** panes change by a 120 ms crossfade, no sliding, no parallax.
- The camera pane never starts the camera by itself the first time (Camera view); leaving the pane,
  opening a story over it or hiding the page stops the camera at once.
- **Wide screens (≥ 1024 px):** no panes. The map keeps its 420 px panel as now; a story opens as a
  dialog over the map; the camera is offered only where the device reports a rear camera and an
  absolute compass.

**As built (X3, 11 Dec 2026; `src/components/shell/{PaneRail,Panes,panes}.ts(x)`, handoff
`docs/handoff/33-x3-shell-stories.md`).**

- **The rail is at the foot of the screen**, a 48 px paper bar with a hairline above it (`.dm-rail`),
  not inside the sheet: inside it, a peek whose place line wraps (Bangla often does) pushed the rail
  out of the peek. The peek is 6rem of place name and summary **plus the rail** (`--rail-height`), so
  at the peek stop the rail is the peek's bottom edge; at half and full the sheet's body ends above it.
  Each tab is a 44 px target with its icon **and a short word** ("গল্প · মানচিত্র · ক্যামেরা"):
  three bare icons did not pass the uncle-in-Kapasia test. The current one is in the accent with a
  3 px accent underline. It is **server HTML**: plain links (`/?place=…&pane=stories`) that work
  before the panes' code arrives (a full load of that address opens on that pane).
- **The side panes slide over the map**; the map itself never moves (moving MapLibre's canvas would
  redraw it and fight the live map's frame loop). The panes stop above the rail, which stays on top
  in every pane. While a side pane is open, the map's controls under it are `inert`.
- **Gestures:** a sideways swipe that starts on the rail, on the sheet's handle (the sheet lets go of
  its own drag, `pointercancel`), or anywhere in an open side pane; a swipe is sideways only when
  clearly more across than down (1.2 : 1, after 10 px). The pane follows the finger and settles on a
  critically damped spring (the sheet's, ~280 ms): a quarter of the screen or a 400 px/s flick moves
  one pane, never two. Nothing listens at the screen's edges or on the map.
- **Keys:** the rail is a tab list (← → Home End move and choose); Ctrl+← / Ctrl+→ anywhere but in a
  text field; Esc in a side pane goes back to the map.
- **History** as specified: from the map one entry (`?pane=` added to the map's own address); between
  the side panes the same entry; back to the map is the browser's Back when this visit pushed it,
  otherwise the address is put right in place. The map's own navigations (a place restored on arrival)
  keep the pane in the address.
- **Reduced motion:** the 120 ms crossfade; a swipe does not follow the finger, the pane changes on
  release.
- **Wide screens:** the rail is hidden; `?pane=stories` (from a link) opens the stories as a dialog
  over the dimmed map, and Esc closes it. Nothing on a wide screen leads to it yet.
- **A pin or a line tapped on a phone opens the work's story** over the map (Live map, "A tap");
  wide screens keep the preview in the sheet. **A work card in the sheet still opens the full page**
  on a phone, as in round 1: the way back to the sheet (its stop and scroll, `map-return.ts`,
  `kept-pages.ts`) is built around that page. The stories pane is where cards open stories.
- **The camera pane** is the camera view (X2; Camera view, "As built"). Its start card keeps the
  placeholder's "আজকের তালিকা দেখুন" (the map with the sheet at half).
- **Landmarks and focus** (X3 check, 11 Dec 2026): the rail's tab list is inside a `<nav>`; the
  side panes are tab panels (`aria-controls`) in a named region; a pane reached by a swipe, Esc,
  Ctrl+arrow or a button in the pane being left takes the focus (the map's tab when back on the map);
  a tap on the rail keeps it on the tab. On a wide screen `?pane=stories` is a modal dialog that
  takes the focus, and the map under it is inert; Esc closes it and the focus goes to the place's
  (or the country's) heading in the sheet. The accent ring round a pane or a tab that was given the
  focus shows only when the last thing done was a key (`data-keyed` on `<html>`): after a swipe or
  on a page that opens on a pane it was a stray green frame round the screen (X3 second check).
- **Network step 1, the Feed** (only with `DESHMAP_NET_PAGES_FEED=on`; off, everything above stands).
  The left pane is the Feed: its rail word is "ফিড" / "Feed" (icon unchanged) and it holds two tabs,
  "এখন" / "Now" first and "সব কাজ" / "All works" (the stories pane, Stories). The pane id stays
  `stories`, so its addresses and Back are as above. A full load of `/?pane=stories` draws the
  first Now page on the server, laid out exactly as the live pane, which takes over without a
  move (known limit: it keeps the room of Pages to follow at the top, so for a device that already
  follows something the list moves up once at load; the server cannot know what it follows).
  Without scripts the tabs, chips and buttons are not drawn, only the links. On a wide screen a
  "Feed" pill in the sheet panel's header (from 1024 px) opens the same dialog over the map.

### Live map

- **Follow me.** The round near-me button becomes three states, each with its icon and spoken label:
  off (location arrow outline: "আমার কাছে" / "Near me") → **following** (filled arrow, accent:
  "আপনাকে অনুসরণ করছে" / "Following you") → **turning with you** (filled arrow in a compass ring:
  "আপনার দিকে ঘুরছে" / "Turning with you"; only where the phone gives a heading) → back to off.
  The first tap asks for location (never on page load); once allowed on this device, later visits
  open following. On iPhone the same tap asks for the compass.
- **While following** the dot sits low on the screen (about two thirds down the visible map, above
  the sheet's peek), the map eases to each fix and, when turning with you, its bearing eases the
  short way round. Dragging the map stops following: a pill "আমার কাছে ফিরুন" / "Back to me" appears
  above the sheet (44 px, `--surface`, hairline, accent icon); one tap resumes. Zooming by pinch keeps
  following. Camera moves stay short and never bounce.
- **Heading cone.** From the dot, a wedge 56 px long whose width is the compass's accuracy (30° to
  90°; the phone's estimate, wider when it is unsure), `--river` from 35% to 0, turning with the map
  (`rotationAlignment: 'map'`). No heading → no cone. A poor compass → the widest cone and, once per
  visit, the calibration hint (Camera view).
- **Boundary notice.** When the phone finds it has crossed into another union or pourashava (the
  on-phone lookup of near-me; nothing is sent), a card slides from under the search pill: "আপনি এখন
  রায়েদ ইউনিয়নে — এখানে ১২টি কাজ" / "You're in Rayed union — 12 works here", with "দেখুন" / "See"
  (the place's sheet) and a close button; it leaves by itself after 6 s (stays while touched or
  focused). The count is the map's own count for that place (the same as its chip). It shows only
  after two fixes in a row inside the new place with accuracy better than 100 m and more than 50 m
  past the line (no flapping on a border road), at most once per place every 10 minutes. When the
  accuracy circle still crosses the line it says "সম্ভবত" / "probably" ("আপনি সম্ভবত রায়েদ
  ইউনিয়নে"). One light vibration (20 ms) where the phone has it, off with reduced motion or when the
  person turns it off in the layers panel. Announced politely to screen readers (`aria-live`).
- **A tap** on a pin, a line or a work's card opens its story (Stories); round 1's preview in the sheet
  stays on wide screens. A tap on a place still chooses the place.
- **Nearby exact sites.** A P1 pin or P2 line within about 300 m gives one ring that spreads and fades
  (1.2 s) the first time it comes near in a visit; never repeated, never looping. Reduced motion: a
  steady accent ring instead.
- **"Find it" chip.** Bottom left above the sheet, beside the legend's place: "খুঁজে দিন · ১৪" /
  "Help find · 14", the works around you (the union you are in) that have no exact site and are not
  purchases, in any stage but cancelled whatever the map's filters (`FIND_IT_ORDER`, 19 Dec 2026). A tap opens the Find it list (Capture and Find it). Hidden when that count is zero.
- **Location refused or unavailable:** the map stays where it was (the last place, else the country)
  with today's picker and search; one line in the sheet says what happened and how to allow it later.
  It never asks again by itself.
- **Battery:** fewer fixes when the phone is still, none while the page is hidden; nothing on screen
  changes for it.

**As built (X1, 10 Dec 2026; `src/components/live`, handoff `docs/handoff/24-x1-live-map.md`).**

- **The round button** (`data-live` = off / locating / following / heading / free): an outline arrow
  (off), a filled arrow (following), a filled arrow in a ring (turning with you), always on the accent
  disc; a spinner while the first fix is awaited. Its label is the state ("আপনাকে অনুসরণ করছে", "আপনার
  দিকে ঘুরছে", "আমার কাছে ফিরুন"). A second press offers "turning with you" only once the phone has
  sent a compass reading; without one it turns following off. On an iPhone each press asks for the
  compass inside the press (`askCompass`, `src/components/live/start.ts`). The country sheet's "কাছের
  কাজ দেখুন" starts following too.
- **The first fix does what "near me" did:** the upazila is selected and the sheet rises to half with
  the near-me card (union, "this stays on this phone"); the camera does not frame the upazila but
  glides onto the visitor at zoom 15 (kept when the map is already at 13 or closer). The glide is
  eased on the screen, not in degrees: every frame the dot's distance from its place shrinks by the
  same share however much the zoom grows, so from the country view it comes straight in (easing the
  centre and the zoom side by side swung it off the screen and back: X1 check, fixed 10 Dec). Walking
  on, the near-me card names the union the phone is in now (none once the visitor has left that
  upazila), in the notice's words: "আপনি এখন X ইউনিয়নে আছেন।" when the crossing rules took it with the
  accuracy circle inside, "আপনি সম্ভবত …" otherwise (and before the live map has taken one).
- **The dot two thirds down what can be seen:** from under the search pill to the sheet, or, on a
  phone, to the top of the legend less 12 px, because the legend stands over the map's foot in the
  dot's column (at the half stop the dot is at about 178 px of 740). A card under the search pill
  (the boundary notice, the calibration hint, the rough-position line; `data-live-card`) pushes the
  dot below it with room for the 56 px cone, as far as the view goes (12 px above its foot): at the
  half stop with the three-line Bangla notice the dot stands at about 217 px and only the cone's
  faded tip is under the card. The dot's place on the screen eases there and back (τ 160 ms) as cards
  come and go. The glide, the easing (position τ 280 ms, heading 160 ms, bearing 220 ms) and the
  zoom-in are done by the frame loop, not by `easeTo`: the sheet's own padding moves stopped an
  `easeTo` half-way. The camera is set only when the frame changes it (centre by a tenth of a pixel,
  zoom, bearing or padding): a fix or a compass reading that changes nothing draws nothing. While a
  turn, the zoom-in or the glide is under way the camera moves every frame, however small the step;
  a turn lands on the bearing itself once within a tenth of a degree, so the loop always stops
  (`data-moving` goes back to false) and a phone standing still draws nothing. While
  following, a pinch or the wheel zooms about the middle and the camera comes back once the gesture
  ends, with nothing (no finger, no pinch, no wheel) still at work; two fingers never let go, though
  the point between them moves, as it always does with real fingers (MapLibre starts a drag for it);
  one finger drags and lets go ("free"); after a drag on a turned map it turns back to north
  (everywhere else the map is north-up).
  Panning with the arrow keys lets go as a drag does (stage 1 fixes, `src/components/live/keys.ts`);
  a keyboard zoom keeps following, as the wheel does.
  Choosing a place (a tap, the picker, search, the browser's Back) lets go too; "দেখুন" on the notice
  and the "Find it" chip select a place without moving the camera.
- **The dot** is a DOM `Marker` (`rotationAlignment: 'map'`): 16 px with its 3 px ring (22 px), a
  hollow ring past 100 m with "আপনার অবস্থান মোটামুটি (± ১৫০ মিটার)" under the search pill; the halo
  is the accuracy at its true size. The cone's width: twice an iPhone's `webkitCompassAccuracy`
  (30°–90°); 60° on Android, which gives no estimate; 90° and the calibration hint (once per visit)
  when an iPhone says its compass is off by more than 25° or cannot tell. A compass reading within
  1° of the last one taken, with the same cone, is not taken at all (a phone on a table sends sixty
  a second, trembling by tenths of a degree). The old `dm-here` circle layer is no longer used on the
  map route.
- **The boundary notice** names the union, pourashava or city corporation (where the phone's
  outline files have no union, nothing is said). The first place after a press is not announced (the
  near-me card says it); on a visit that started following by itself it is. The first place needs
  one good fix (a phone standing still sends no second); a crossing needs two in a row, as above.
  The count is the union-tier place tile's `nw` (the chip's number); none: "এখানে এখন কোনো কাজ
  নেই". It stays while it has the focus, a finger or the mouse. The vibration is not given for the
  first place. The setting is in the layers panel ("লাইভ মানচিত্র"), shown where the phone can vibrate.
- **Nearby exact sites:** an accent ring, at most four at once, looked for at most every 2 s and when
  the works tiles arrive (a phone standing still sends no new fix); under reduced motion a steady ring
  for 2.5 s.
- **"Find it"** stands **above** the legend at the bottom left (the legend stays: it explains the
  pins and lines), "Back to me" above it at the bottom right: on a 360 px phone the legend is 264 px
  wide, so neither fits beside it. The count is the union tile's `nx`: the works the chip counts that
  have no pin or road line (`work.best_precision` > 2) and are not purchases (`work.site_kind`
  'purchase' has no site to find; left out since the stage 1 integration, `src/lib/map/server/data.ts`).
  The boundary notice's "not known" count is the same number. A tap opens the union's sheet until X4's
  Find it list exists.
- **Location refused:** the picker with "অবস্থান পাওয়া যায়নি…" and "পরে চালু করতে ব্রাউজারের ঠিকানার
  পাশের চিহ্নে চাপুন, তারপর “অবস্থান” চালু করুন।". **No fix in time** (no fix after 5 s, or the
  precise watch fails: it times out after 20 s, or the phone has no position): one coarse fix is
  asked for (`enableHighAccuracy: false`, up to 5 minutes old, as round 1's "near me" did) while the
  watch goes on; it follows with that, shown as rough. Since the stage 1 fixes it no longer waits
  for the precise watch's 20 s timeout, and an answer that arrives after the live map was stopped
  and started again is dropped (it belongs to the old start). Only when both fail does the picker open, with "অবস্থান পাওয়া যায়নি…" and
  "খোলা জায়গায় বা জানালার পাশে গিয়ে আবার চেষ্টা করুন।": never the advice to allow what was allowed. **A later visit** follows by itself only on a bare
  map address, only when this device gave a fix before (`deshmap.live.v1`) and only when the browser
  says the permission is "granted"; the sheet then stays at peek. Otherwise the last place opens, as
  before.
- **Battery:** after 30 s within a small circle (15 m, up to 50 m for a rough fix) the watch is
  replaced by one fix every 15 s until the phone moves; while the page is hidden no watch, no poll,
  no compass and no frame loop (a poll already on its way when the page hides starts nothing more).
- **What the server learns:** nothing new. The outline files are the same for everyone; the counts
  come from the place tiles already on the phone. But a map that follows fetches the tiles of where
  the visitor is (works and basemap at zoom 14, about 2.4 km a tile; places at 12), as it does when
  someone looks there by hand. **Owner decision:** keep, or cap the follow zoom so tile requests stay
  coarser.

### Camera view

- **Start.** The first time, the pane shows a start card on the paper colour: what it does ("ক্যামেরা
  ধরলে কাছের সরকারি কাজ দেখাবে"), that video never leaves the phone and nothing is recorded until the
  shutter, and one primary button "ক্যামেরা চালু করুন" / "Turn on the camera". That tap asks for the
  camera and (on iPhone) the compass. Refused: the card says how to allow it and offers the list of
  works near you instead.
- **The view.** The rear camera fills the pane. On it float **cards** for works with a pin or a road
  line within about 1 km (a line counts by its nearest point): at most 6, nearest first, an open tender
  before others at the same distance. A card stands at the work's direction (left-right by its bearing
  against the phone's heading over the camera's width) and its distance (nearer lower and a little
  larger); cards never overlap (a later one steps up). A work outside the view gathers at the left or
  right edge as an arrow with a count ("← ৩টি").
- **A card** (`--surface` at 94% with `--float-shadow`, 16 px radius, the 3 px stage bar on the leading
  edge, never text straight on video): the work-type glyph in its stage circle (with the basis ring of
  the pin), a short headline ("এই রাস্তা" / "This road" for a line you are within 30 m of, else the
  headline), the money (`৳ ১.২ কোটি`), the stage chip, the key date ("জুন ২০২৬"), and on its own line
  the distance with a small arrow turned to the work: "প্রায় ১২০ মিটার" / "about 120 m". A tap opens the
  work's story. Within 25 m of a pin the card adds "এটাই কি জায়গাটি?" / "Is this the site?"
  (Capture).
- **P3-P6 works never float.** A bottom tray says what is true: "আশেপাশে রায়েদ ইউনিয়নে: ১২টি কাজ, সঠিক
  জায়গা প্রকাশিত নয়" / "Around you in Rayed union: 12 works, exact sites not published", with "তালিকা"
  / "List" (the union's works). No card, arrow or dot is ever drawn for them.
- **When the sensors are not good enough** (no absolute heading — Firefox, most computers —, compass
  accuracy worse than 30°, or GPS worse than 50 m): no card floats. The view shows the same works as
  a list over the camera, nearest first, with distances only, and one line why ("কম্পাস নির্ভরযোগ্য নয়
  — তালিকায় দেখাচ্ছি"). **Calibration hint:** a small card with a still drawing of a figure-of-eight and
  "ফোনটি বাতাসে ৮ আঁকার মতো ঘোরান" / "Move the phone in a figure of eight", shown when the compass
  reports poor accuracy; never animated in a loop.
- **Controls:** the shutter, a 64 px round button bottom centre (white ring on a dark disc, the one
  primary action); bottom left the map (44 px); bottom right list/cards (44 px); top right "কেন
  প্রায়?" / "Why 'about'?" (help: GPS and compass error, what is shown and what is not).
- **Motion.** Cards follow the heading through a low-pass filter so they do not shake; the camera's
  own picture is never animated. Reduced motion: no easing or scaling of cards; they still move with
  the phone, which is their meaning.
- **Requests:** the works come from the tiles at zoom 12 only (about 10 km tiles): the server learns no
  more than map browsing tells it. The camera frames never leave the phone.

**As built (X2, 11 Dec 2026; `src/components/camera`, handoff `docs/handoff/34-x2-camera.md`).**

- **What it reads.** One JSON tile per zoom-12 square, `GET /api/tiles/cards/12/{x}/{y}` (any other zoom
  is a 404): every work with a pin or a road line in that square in any stage but cancelled
  (`CAMERA_STAGES`, 19 Dec 2026: the map's default "works now" left the camera nearly always empty; an
  open tender only until its closing date), with what its card says (headline in both languages, the official title
  cut at a word near 140 characters, money, stage, key date, basis) and its sites (points) or
  stretches (lines simplified to about 3 m), plus each union-tier place of the square with `nw`/`nx`
  (the chip's count, and "Find it"'s in the camera's own stages). The phone asks for the square it is in and the eight around it,
  once each per page: the same nine wherever in its square it stands, so the server learns the
  10 km square and no more (X2 check: asking for the one to four squares 1.1 km reached into told
  it the phone was within a kilometre of their shared edge). The nine are at most about 9 × 2.3 KB
  gzip. A work with sites in several squares arrives in each with that square's sites; the phone
  merges the copies by record id (`mergeWorks`) so its nearest site does not depend on which tile
  came first. The union it stands in comes from the near-me outline files on the phone
  (the live map's `AreaFinder`). A P3-P6 work has no position in it at all.
- **Start card** as specified, with a second, quiet "আজকের তালিকা দেখুন". The button asks for the camera
  (`facingMode: environment`), the GPS (the live map's `LiveSensors`, battery saver included) and, on
  an iPhone, the compass, all inside the tap. Coming back to the pane in the same visit starts the
  camera again without the card; a new visit shows the card again (nothing is remembered).
- **Cards**: at most 6, nearest first (an open tender first at the same 10 m), 236 × 112 px (narrower on
  a narrow pane), scaled to 85% at 1 km (not under reduced motion); a nearer one stands lower; a card
  that would overlap steps up. The work faced (the nearest within 8° of straight ahead) is placed
  first, so near works clamped at an edge cannot push it off the screen; a work in view that finds no
  room below the top band, or comes past the sixth, is counted in a middle pill "এখানে আরও ২টি" /
  "2 more here" between the edge counts, whose tap shows the list (X2 check: such works used to
  vanish uncounted). Lines: the type glyph in its stage circle (a dashed ring when matched or an agent's
  pick, as the pin), headline ("এই রাস্তা" within 30 m of a road line) and under it the official title
  muted (one line each: several works of one office share a headline); money and the stage chip; the
  arrow, "প্রায় ১৫০ মিটার", and the key date as month and year ("জুন ২০২৭", `formatMonthYear`). A tap
  opens the story, with the nearby works as its next/previous list. "এটাই কি জায়গাটি?" is X4's.
- **Direction.** The heading is the direction of the **back camera** (−z), worked out from the
  absolute `alpha, beta, gamma` (`cameraHeading`), not the top of the phone that the live map uses;
  lying flat it uses the top; in between the top's share fades in as the camera's ground direction
  shortens (below 0.6), so lowering a phone rolled sideways turns the cards smoothly (X2 check: a
  quarter turn at a threshold before). Screen rotation is not used: it does not turn the back camera.
  iPhone: `webkitCompassHeading` as given, also without the screen angle (the live map adds it for
  the top of the phone), so the iPhone and Android paths agree in landscape (`readCompass`); to be
  checked on a real iPhone held upright, in portrait and in landscape. Horizontal view: a 66° main camera across the long side of its
  picture, cut to the pane by `object-fit: cover` (`visibleFov`: about 37° on a 360 × 692 portrait
  pane). Low-pass: τ 180 ms (60 ms under reduced motion), each frame, written straight to the DOM.
- **Out of view**: "← ৮টি" / "৪টি →" pills under "কেন প্রায়?" in the top band (in the middle of the
  screen they covered cards).
- **List** (no compass reading within 3 s, an iPhone saying ±30° or worse, GPS worse than 50 m, or
  chosen with the bottom-right button): the same cards without the arrow, nearest first, in a
  scrolling panel over the camera, with the one line why. A refused camera (or none) shows the list on
  the paper colour with how to allow it. With no compass on an iPhone the list offers "কম্পাস চালু করুন".
- **Calibration hint**: a small card top left with a still figure of eight, when an iPhone says its
  compass is off by more than 25° (Android gives no estimate: no hint there); closed by its ×.
- **Tray**: "আশেপাশে তেঁতুলঝোড়া ইউনিয়নে: ১৫টি কাজ, সঠিক জায়গা প্রকাশিত নয়" (the count is `nx`, the
  live map's "Find it" number: purchases, which have no site, are not in it); with none, "জায়গা অজানা
  এমন কোনো কাজ নেই". "তালিকা" goes back to the map and chooses that union with its sheet at half.
- **Controls** as specified. The **shutter** takes a still of the video and opens the capture flow over
  the camera (card 4b); the nearest exact work within 300 m is chosen first. With no work within
  300 m, or a rough position (worse than 50 m: the nearest of a rough fix may be another work), it says
  so as a hint and the flow starts with search. While the flow is open the picture stands still and the
  GPS and compass stop; nothing leaves the phone before "পাঠান" / "Send".
- **Stopping.** The camera, the GPS and the compass run only while the pane is the one chosen, no
  story covers it (the address is the map's own, `/`), and the page is visible. A story opened from a
  card stops them all; Back starts them again without the start card.

### Stories

- **The stories pane** is the feed of the place on the map (the same sections and order as the sheet:
  open tenders, under way, …) as a list of tall cards (headline, place and precision badge, money,
  stage), two per row from 600 px. A tap opens that work's **story** over the panes. With the
  network step 1 switch on it is the Feed's "All works" tab, beside "Now" (The three panes).
- **A story** is full-screen and shown in parts, with thin progress marks at the top (one per part,
  `--line` with the current one `--fg`): (1) what and where — headline, the official title, the place
  with its precision badge and the mini-map; (2) the money — value with what it is, estimate and
  contract; (3) the timeline (the work page's `StoryTimeline`); (4) who — firm and buying office;
  (5) photos — approved citizen photos, only when there are some; (6) how we know where (docs/LOCATE.md);
  the AI explanation, labelled machine-written, in part 1 when there is one.
- **No timer.** A story never moves on by itself (Bangla needs time; nothing loops). Tap the right two
  thirds for the next part, the left third for the previous; at the last part the next tap opens the
  next work. A horizontal swipe moves to the next or previous work; a swipe down closes the story to
  the list; a swipe up — or the "পুরো পাতা" / "Full page" button, always visible at the bottom — opens
  today's work page. Visible 44 px "আগের" / "পরের" buttons (also for keyboard and screen readers,
  which read each part as a region with its heading).
- **Bottom row** of a story: full page (primary), follow, share — the existing buttons.
- **Motion:** parts change by a 120 ms fade; works slide. Reduced motion: every change is the fade.
- Card to story uses a View Transition from the card's headline; reduced motion: none.

**As built (X3, 11 Dec 2026; `src/components/story`, `src/app/s`, `src/app/@story`).**

- **The pane:** the place on the map's feed (`/api/stories` = `getPlaceFeed`, the sheet's sections
  and order, eight cards a section, then "আরও কাজ" from `/api/feed`), under a heading "কাপাসিয়া
  উপজেলায় সরকারি কাজ" and one line on what a tap does, with a back arrow to the map. **The tall card**
  (`StoryCard`): the work-type glyph in a 36 px circle of its stage colour (the glyph in `--surface`,
  so it reads in both themes), the stage chip, the headline at title size (three lines), the official
  title muted under it (two lines, and part of the link's name, as on a work card: headlines are a
  type and a place, and six road tenders of one upazila had the same one; X3 second check), the place
  and precision badge, the money as the loudest number, the key date. At least 13.5rem tall, two per
  row from 600 px.
- **A story's address is `/s/<recordId>`.** Opened from inside the app it is drawn over the page that
  stays under it (an intercepting route in the root layout's `story` slot), so the phone's Back
  closes it and the list under it keeps its scroll; a reload or a shared link shows the same story as
  a page of its own, whose close goes to the map at the work's place. While it loads, its frame shows
  at once (`StorySkeleton`).
- **Parts:** what and where (stage, type, headline, the official title, place and badge, the
  mini-map, and the machine-written explanation with its label, when there is one), the money (the
  contract, else the value and what it is, else an amount printed in another currency as printed; the
  estimate beside a contract and "the contract is 10% below the estimate" only where the work page
  compares them; one plain line on what each amount is), the timeline (the work page's
  `StoryTimeline`), who (the firm or "no firm named yet", the office and its place, each a link to its
  page), people's photos (approved only, never the viewer's waiting ones; the part is left out when
  there are none), how we know where (`HowWeKnow`). Each part is a region named by its heading; the
  marks at the top are a list read as "part 2 of 5".
- **The top line** says only "অংশ ২/৫" and the close button; the part's own heading is in the part.
- **Swipes up and down** are the story's only on a part that fits the screen. A part longer than
  the screen (a long timeline, the explanation) scrolls instead (`touch-action` by `data-scrolls`), and
  then only sideways swipes, the buttons and Back move it: the browser takes a vertical movement for
  itself where anything can scroll.
- **Buttons:** "আগের" / "পরের" (they read "আগের কাজ" / "পরের কাজ" at either end of the list, and are
  disabled where there is nothing), then "পুরো পাতা" (primary), follow and share. Keys ← → and Esc.
- **No shared-element morph from the card.** React refuses two view transitions of one name on the
  screen at once, and the card stays on the screen under the story (the list keeps its scroll). The
  story fades in (160 ms) and out (120 ms); another work slides from the side it comes from.
- **On a wide screen** a story is a 32rem dialog over the dimmed page.

**After the X3 check (11 Dec 2026, handoff `docs/handoff/33-x3-shell-stories.md`, "After the independent check").**

- **Every swipe and tap counts**, also while a story fades in, while a work slides in, and while the
  next work is still loading: two quick swipes go two works on. A tap made then never reaches the card
  under the story.
- **"জায়গাটা কীভাবে জানি" is never empty.** Where no particular way of knowing applies (about half of
  all works: an e-GP work at union, upazila or district precision), the part says what the small map
  says ("ঠিক কোন জায়গায় কাজ, তা প্রকাশিত হয়নি। কাজটি শিবগঞ্জ উপজেলার কোথাও।"), or, with nothing
  drawn, why not and how the record writes the place. The part's heading is not repeated inside it.
- **Swipes up and down on a part that scrolls** (supersedes the note above): pulled down while
  already at its top, the story closes; pushed up while already at its foot, the full page opens. A
  movement that scrolls the part is only a scroll.
- **The official title is clamped to three lines** with "পুরো শিরোনাম" / "Full title" (and back)
  when it is longer: multi-site LGED and Zilla Parishad titles made part 1 up to 1,700 px tall.
- **"এই কাজের শেষ অংশ।" is spoken, not shown**: between the buttons it wrapped onto four lines and
  shortened the last part; the button's own "পরের কাজ" shows it.
- **A pin's story has a list**: the place's feed, as in the stories pane (the work where it stands,
  else first), arriving a moment after the story opens; "পরের কাজ" and sideways swipes then work.
- **The list keeps its place**: after a work's full page and Back, Back, the stories pane comes back
  with its cards, its "more" pages and its scroll (for 30 minutes, in this page only), and closing a
  story gives the focus back to the card of the work last shown.

**After the second X3 check (11 Dec 2026, handoff 33, "After the second check").**

- **A push or pull made while a story fades in or the next work slides in counts too.** The part is
  only a picture then and the finger is on the page, which may not pan: the story scrolls the part
  with the finger itself and lets it run on when the finger lifts (slowing as a phone's scroll does);
  pulled down at its top it closes, pushed up at its foot it opens the full page, exactly as later.
  "Every swipe and tap counts" now includes these.
- **"জায়গাটা কীভাবে জানি" says how, not only where.** For an area (P3-P5) a first sentence says
  how DeshMap read it, from the evidence the build stored: the record's own text names the place;
  the record names the office's own district and nothing closer; the tender's lot box gives it; an
  LGED road ID whose first five digits are the upazila's code (the line not drawn); a local council's
  own website; and, said plainly as the office's and not the work's place, the office that gave the
  work, or where nearly all of that office's placed works are. Codes whose plain meaning is not
  certain (a region turned into districts, a union since made a pourashava, a road name placed in the
  office's district) get no sentence; the small map's sentence follows in every case. On the work
  page this is not shown yet (its map caption is above; for the work-page or location owners).

### Capture and Find it

- **Shutter → photo.** The shutter takes a still from the camera (no sound); where the stream cannot
  give one, the phone's own camera opens through the file picker. The photo goes into the existing
  photo contribution (before / during / after tag, moderation, EXIF handled as now).
- **Which work.** The next screen asks "কোন কাজের ছবি?" / "Which work is this photo of?": the nearest
  work with a pin or line within 300 m chosen already (its card), others near you below (any stage
  but cancelled, as the camera floats them; 19 Dec 2026), and "অন্য
  কাজ খুঁজুন" / "Find another work" (search). Nothing is sent until the person presses "পাঠান" / "Send".
- **"Is this the site?"** For a work with a pin or a stretch: three 44 px buttons "হ্যাঁ, এটাই" / "Yes,
  this is it" · "না" / "No" · "নিশ্চিত নই" / "Not sure" (the `confirm` contribution, LOCATE.md method 8).
  Only the answer is sent; the phone may use its own distance to the pin to decide whether to ask.
- **"Pin it here".** For a work with no exact site, a separate switch, **off by default**: "এখানেই পিন
  দিন — আমার এখনকার অবস্থান (প্রায় ১২ মিটার নির্ভুল) এই ছবির সাথে পাঠান" / "Pin it here — send my
  current position (accurate to about 12 m) with this photo". Turning it on shows the dot on a small map
  so the person sees what is sent. This is the only way a position leaves the phone.
- **After sending:** "পাঠানো হয়েছে। মডারেটর দেখার পর সবাই দেখবে।" / "Sent. Everyone will see it once a
  moderator has looked." The author sees its status (the existing status chip) in `/me`.
- **Find it** (from the live map's chip): a list of the works in the union you are in that have no
  exact site and are not purchases, in any stage but cancelled (the camera's stages, so a work pinned
  from the list then floats in the camera), nearest-stage first (open tender, under way, overdue, then
  planned, tender closed, completed, completion unpublished), each a work card
  with "জায়গা জানা নেই — এই ইউনিয়নের কোথাও" and one action "আমি জায়গাটা চিনি" / "I know where this is",
  which opens the capture flow for that work with "Pin it here" offered. The list comes from the
  union's feed (the same request as choosing the union on the map); the position is not sent. Above
  the list one quiet line of progress: "এই ইউনিয়নে ৩টি কাজের জায়গা মানুষ নিশ্চিত করেছেন" / "People
  have confirmed the site of 3 works in this union". No points, badges or leaderboards.
- Every capture screen has one primary action and a way back; nothing in it is shown to anyone but
  the author and moderators until approved.

**As built (X4, 11 Dec 2026; `src/components/capture`, handoff `docs/handoff/41-x4-capture.md`).**

- **One screen, one action.** The capture flow is one scrolling screen — the photo, "কোন কাজের ছবি?",
  the before / during / after tag, then "এটাই কি জায়গাটি?" or "এখানেই পিন দিন" — with "পাঠান" in a bar
  that stays at the foot. Nothing leaves the phone before "পাঠান", **the photo included** (the
  contribute page uploads on choosing; here the upload is part of sending). The answer and the pin go
  as their own items after the photo set; if one of them is refused, "পাঠানো হয়েছে" says what was not
  sent.
- **Which work:** with a position, the nearest work with a pin or line within 300 m is chosen and up
  to five others are listed, nearest first ("প্রায় ৪০ মিটার"); the works come from `/api/near/12/x/y`
  for the 3×3 block of zoom-12 tiles around the phone's own tile — always the same nine wherever in
  the tile the phone is, so the requests reveal that tile and nothing finer (check fix, 11 Dec:
  asking only for the neighbours near an edge narrowed it to a 600 m band) — and distances are
  measured on the phone. Without one, "কাছের কাজ দেখতে আমার অবস্থান নিন" asks for it on a tap. "অন্য কাজ
  খুঁজুন" searches (the site's search) and a chosen work's sites come from `/api/capture/work`.
- **The road you are on** (card 1b, 20 Dec 2026; `src/components/capture/road-snap.ts`, handoff
  `docs/handoff/47-road-snap.md`). On a fix of ± 50 m or better the flow also fetches the LGED road
  lines of the same nine tiles (`/api/roads/12/x/y`, tile numbers only; never on a rough fix) and
  works out on the phone which road it is on: within 30 m plus the fix's accuracy (counted up to
  50 m), a road's parts from every tile joined first. Where roads meet it names every road within the
  nearest's distance + max(10 m, accuracy), at most three. Under "কোন কাজের ছবি?": "আপনি এই সড়কে আছেন" /
  "You are on this road" ("আপনি এর একটি সড়কে আছেন" at a junction), the road's name as LGED writes it
  (in English; "মানচিত্রে নাম নেই এমন একটি সড়ক" when it has none) and "এলজিইডির সড়ক মানচিত্র থেকে".
  Then "যে কাজের নামে এই সড়ক আছে" / "Works that name this road": the works whose title names that road
  (pub.work_road, only while the gate `road_named` is open), any stage but cancelled, without a pin or
  line and not already listed above, nearest-stage first then newest, up to five with "সব মিলিয়ে ৯টি:
  বাকিগুলো নিচে খুঁজে নিন।" when some are not on the screen (a total, so a chosen work past the server's
  eight is counted right); each a button with its headline, stage chip and month, and one plain line
  on why it is listed. **None is chosen for the person**; choosing one goes on to "এখানেই পিন দিন".
  "No work within 300 m" shows only when there are no road works either. Nothing about the road is
  sent; the flow keeps it for the road's own questions later.
- **What the photo shows** (card 2, 20 Dec 2026; `src/components/capture/PhotoShowsTap.tsx`, rule
  `src/lib/contrib/photo-shows.ts`, handoff `docs/handoff/49-type-tap.md`). As soon as there is a
  photo, above "কোন কাজের ছবি?": "ছবিতে কী আছে?" / "What does the photo show?" and five large buttons
  (56 px, two to a row, an icon each, "অন্য কিছু" across the last row): "রাস্তা" / "Road", "সেতু বা
  কালভার্ট" / "Bridge or culvert", "ড্রেন বা নালা" / "Drain", "ভবন" / "Building", "অন্য কিছু" /
  "Something else", in the page's language. A radio group like "Is this the site?" (one tab stop,
  arrow keys, a second tap clears); optional, it never holds back "পাঠান". A tap keeps only that
  kind in all three lists — works near you, works that name the road, the search — road = road works,
  bridge or culvert = bridge and culvert works, drain = water and sanitation, irrigation and
  embankment, building = school, health and other buildings, religious and community, market and
  ghat; a work whose type is "other", repair and maintenance, or not known is never hidden, and the
  chosen work never is. A work the flow chose by itself (the nearest) that the tap rules out gives
  way to the nearest one it keeps; one the person chose stays. Under "কোন কাজের ছবি?" one line says
  "শুধু সেতু ও কালভার্টের কাজ দেখানো হচ্ছে। অন্য ধরনের ৪টি কাজ লুকানো আছে।" with "সব কাজ দেখুন" /
  "Show all works" (44 px), which turns the narrowing off and becomes "শুধু এই ধরনের কাজ দেখুন";
  "অন্য কিছু" shows no line and hides nothing. A search with nothing of that kind says "এই ধরনের কোনো
  কাজ পাওয়া যায়নি।". The tap goes with the photo set; moderators see "যিনি পাঠিয়েছেন, তাঁর মতে ছবিতে
  আছে: সেতু বা কালভার্ট" and "তাঁর নিজের বাছাই; যাচাই করা হয়নি।" above the photos. It is shown nowhere
  else, the author's `/me` included.
- **A photo's own stored place** (EXIF GPS, read on the phone, `src/lib/contrib/photo-place.ts`): when
  the photo has one, a switch under it, off: "ছবিতে লেখা স্থানও পাঠান" / "Also send the place stored in
  the photo", with what that means (only moderators see it, deleted at their decision, within 300 m of
  a pin it counts as a yes). Off, the photo is drawn again on the phone (no tags at all: no place, no
  time) before upload: "বন্ধ থাকলে ছবি থেকে স্থান মুছে তারপর পাঠানো হয়।" A PNG or WebP, whose tags the
  phone does not read, is always drawn again. The foot line says "ছবিতে লেখা স্থান শুধু মডারেটর দেখবেন…"
  while it is on.
- **"Is this the site?"** is the shared `SiteConfirm` (three 44 px answers as a radio group with one
  tab stop and arrow keys; a second tap clears). Asked when the phone has no position or is within 300 m (+ its accuracy, at most
  100 m) of the site; leaving it unanswered sends no answer.
- **"Pin it here"** is a checkbox switch, off, disabled until the phone has a position ("অবস্থান নিন"),
  and refused past ± 50 m ("আপনার অবস্থান মোটামুটি (± ১৫০ মিটার): পিনের জন্য যথেষ্ট নির্ভুল নয়…").
  Turned on, the "small map" is an SVG drawn on the phone (`HereDot`): the dot in `--river` with its
  accuracy at true scale, the known pins and lines around it from the near tile, a 50 m bar and the
  coordinates in figures — **no basemap tile is fetched for it**, since a tile at that zoom would tell
  the server roughly where the person is before they press "পাঠান". The line at the foot changes from
  "আপনার অবস্থান এই ফোনেই থাকে" to "যা পাঠানো হবে: মানচিত্রের এই বিন্দু…". The pin is sent with zoom 17
  (the drawing's scale) and its accuracy, which moderators see ("ফোনের নিজের অবস্থান, প্রায় ১২ মিটার
  নির্ভুল").
- **"None of these" — the open report** (card 3a, 20 Dec 2026; `src/components/capture/OpenReportWhere.tsx`,
  rules `src/lib/contrib/open-report.ts`, handoff `docs/handoff/50-open-reports.md`). Once there is a
  photo, the foot of "কোন কাজের ছবি?" has an outline button "এগুলোর কোনোটাই নয়" / "None of these" and
  "ছবিটি তালিকার কোনো কাজের না হলে, খোলা খবর হিসেবে পাঠান।". It replaces the works with "খোলা খবর" /
  "Open report", one line on what that means (no work, shown on the road and the area's page once
  approved, changes no official record) and "বরং একটি কাজ বাছুন" / "Choose a work after all" (44 px),
  which brings the works back; nothing is chosen for the person while it lasts. Below: the before /
  during / after tag, then "কোথায়" / "Where": "আপনি এই সড়কে আছেন" with the road as a choice already
  made when the phone is on one road, "কোন সড়কে আছেন?" at a junction with none chosen ("আপনি মোড়ে
  আছেন: সড়কটি বাছুন, নইলে সড়ক ছাড়াই যাবে।"), and always "এগুলোর কোনোটিতে নয়" / "Not on these
  roads"; then "এলাকা" / "Area": the union, pourashava or city corporation the phone is in, found on the
  phone from the outline files (`src/components/live/area.ts`, by district, the position not sent;
  "এলাকা খোঁজা হচ্ছে…", or a plain line when it fails or the spot is in none). Without a position
  "আমার অবস্থান নিন" asks for one. A switch, off: "আমার সঠিক অবস্থানও পাঠান" / "Also send my exact
  position", "প্রায় ১০ মিটার নির্ভুল। শুধু মডারেটররা দেখবেন; সিদ্ধান্ত দিলেই মুছে যাবে।", offered on a fix
  of ± 1 km or better. Then a grey box "যা পাঠানো হবে" / "What will be sent" (the photo and its tag,
  what it shows, the road by name, the area, and the position or the photo's stored place only when
  turned on) and "যা ফোনেই থাকবে" / "What stays on this phone", with who sees it when. The type tap is
  required here: "পাঠান" stays off with "ছবিতে কী আছে, ওপরে বাছুন।", and without an area with
  "এলাকা জানা না গেলে পাঠানো যায় না।". The foot line says "সঠিক অবস্থান ফোনেই থাকে; শুধু সড়ক আর এলাকা
  যায়।" (or that the position goes, to moderators only). "পাঠানো হয়েছে" then offers "খবরের পাতা
  দেখুন" instead of the work. In both modes the road block lists the road's approved open reports
  ("এই সড়কে নাগরিকদের খোলা খবর": what each shows and its date, each a 44 px link opening in a new tab
  so the photo being sent stays), up to three, with how many in all; they come with the road's tile
  (`/api/roads`), so asking for them names no road.
- **The open report's page** (`/open-report/[id]`): "একজন নাগরিকের খোলা খবর", "একজন নাগরিকের পাঠানো ·
  ২০ ডিসেম্বর ২০২৬", the photos (the shared gallery), then a card: what the photos show ("পাঠানো
  ব্যক্তির নিজের বাছাই।"), the road by its LGED name (in English), the area as a link to its page; and
  "কোনো সরকারি কাজের সঙ্গে মেলানো নয়। কোনো সরকারি তথ্য বদলায় না। একজন মডারেটর দেখে প্রকাশ করেছেন।"
  Waiting, its author sees "Waiting for review" above. No map, pin or line. Not indexed. The place page
  of a union, pourashava or city corporation lists the newest five ("নাগরিকদের খোলা খবর", a 56 px
  thumbnail, what it shows, road, date) before "how exact"; the admin queue shows the place (a link),
  the road with its code, and the attached position with its accuracy, inside-the-area check and an
  OpenStreetMap link, or "no position attached".
- **"এটি কোন কাজ?" — answers** (card 3b; `src/components/contrib/AnswerChooser.tsx`): under the
  report's card, approved answers first: "১ জন নাগরিক বলছেন, এটি এই কাজ:" / "A citizen says this
  is:", the work's headline as a link, its place and precision badge. Several works named: one card
  each, in the order first approved, never ranked, with "নাগরিকেরা ভিন্ন ভিন্ন কাজের কথা বলছেন।
  সবগুলোই দেখানো হলো; কোনোটিকেই সঠিক ধরে নেওয়া হয়নি।" Then the note that it is citizens' word,
  checked by a moderator, and changes no official record. None yet: "এটি কোন কাজ, তা এখনো কেউ
  বলেননি।" The chooser starts closed, as an outline button "এটি কোন কাজ, আপনি জানেন?"; open, it lists
  the road's works (by its LGED name) and the area's ("<এলাকা>-এর কাজ"), each a full-width button
  with headline, stage chip and month, then a search field. A choice shows "আপনার বাছাই" with
  "উত্তর পাঠান" and "অন্য কাজ বাছুন", and that only the work goes, never the position. Sent, or
  waiting, its author sees "আপনি বলেছেন এটি “…”। আপনার উত্তর পর্যালোচনার অপেক্ষায়…" and no chooser.
  On the work's page, under the citizens' section: "খোলা খবরের ছবি, যা একজন নাগরিক এই কাজের বলে
  জানিয়েছেন", each report's photos, "একজন নাগরিক বলেছেন এটি এই কাজ · <date>" and "খবরের পাতা
  দেখুন". The admin queue shows the report (number as a link, its photos, what they show, road,
  area), a warning when it is no longer published, the answers already approved with their counts,
  and a note that the work is the sender's choice.
- **The daily alert switch** (`src/components/admin/AdminAlertSwitch.tsx`): under the `/admin`
  queue, a bordered row with a bell, "প্রতিদিনের নোটিফিকেশন", one line on what it does and "চালু
  করুন" / "বন্ধ করুন"; blocked, unsupported or not set up, it says so instead of a button. The
  notification reads "পর্যালোচনার অপেক্ষায় ৩টি" / "3 items waiting for review".
- **Find it** opens from the live map's chip as a full-screen dialog (Escape or ✕ closes it): the
  union the phone is in, then up to two neighbours within 3 km that have works to find, picked on the
  phone from the place tiles it already holds; `/api/findit?places=…` carries their ids only. Each
  work is its usual card, "জায়গা জানা নেই — X ইউনিয়নের কোথাও", and two buttons: "আমি জায়গাটা চিনি"
  (primary) and "ছবি দিন", both to `/capture?work=…` (the first with a line on standing at the place).
  The quiet line of progress counts approved citizen pins in that union. No points or badges.
- **The work page** says a confirmed site under "how we know" ("সঠিক স্থান · ২ জন নিশ্চিত করেছেন" and
  who confirmed it), links "এটাই কি জায়গাটি? জানান" to the contribute page's new fourth tab "জায়গা
  যাচাই", and says when a pin was taken off by visitors' answers. The precision badge and the
  mini-map are unchanged; the small check on the pin's ring is not drawn yet (the map's style, with
  L2's dotted ring).

## Components

Card (work), stage chip, precision badge, money, date (relative + absolute), place breadcrumb, stat
block, comparison bar, mini-map, timeline (the story), indicator note, photo strip, empty state, skeleton,
toast, sheet, search overlay, filter panel, follow button, share button, language switch, offline banner, letter
(with the network step 1 switch on: the page header, the Now item and fold, the Pages to follow row).

- Cards: `--surface`, 16 px radius, hairline border, no drop shadow at rest; 12–16 px padding; a 3 px
  stage-coloured bar on the leading edge. The work card (`src/components/work/WorkCard.tsx`): headline
  (2 lines) · the official title, muted, 2 lines (the headline is a type and a place; two repairs by
  one office read alike without it) · work-type icon, place (left out inside that place's own feed)
  and precision badge · value (with what it is: estimate, contract,
  allocation) and stage chip · the key date of the stage ("বন্ধ হবে …", "শেষ হওয়ার কথা ছিল …") · the firm
  (hard hat) or else the buying office (building). The whole card is one link.
- Letter (`src/components/work/Letter.tsx`, on the work page after the photos): a heading, one line
  of what it is, and a soft "Make a letter" button that opens it in place (`<details>`, so a phone
  without JavaScript still sees the heading). Inside: the two kinds as radio cards with a one-line
  hint, a quiet note with a lock on `--surface-2` ("what you type stays on this phone…"), name and
  address, the delivery chips (information request only), the question or the papers wanted, then
  the letter itself as a `<pre>` in a hairline card in the body face, wrapping, at most 28 rem
  tall and scrolling inside, and Copy / Print / Download in one row under it. Print hides everything but
  the letter: black on white, 11 pt.
- Pages other than the map share one frame (`src/components/shell/PageFrame.tsx`): a quiet bar with the
  mark and "back to the map", the following bell, the language link, then the page at 42 rem, and a
  hairline footer with muted links to about, sources (`/data`), corrections, privacy and terms.
- Legal pages (`/privacy`, `/terms`, `src/components/legal/LegalDoc.tsx`): an h1, a short lead, a muted
  "checked on" / "last changed" date, an "on this page" list of anchors, then short sections of plain
  sentences and lists, each one thing a person might ask ("Your position", "How long things are
  kept"). The cookie list is a definition list, not a table: name, what it is for, how long it is
  kept, so it reads at 360 px. A word that names a button on the site is bold and spelt exactly as
  the button. Ends with links to the other legal page and to corrections.
- Under every photo and report send button, one centred muted caption: "By sending, you accept these
  rules: Terms of use · Privacy" (`LegalNote`), shown before the first send, every time.
- Map credit: every map that draws the basemap carries it in its bottom corner (© OpenStreetMap,
  Protomaps, "other sources" → `/data#sources`); on the pin picker it sits in the map's own box.
- Timeline: vertical, one node per step, node in the stage colour, missing steps hollow and labelled
  "not published". As built on the work page (`src/components/work/StoryTimeline.tsx`): "not
  published" is a dashed ring in the step's colour with the label in the text colour; "not yet"
  and "did not happen" are a plain hairline ring with a muted label; the connector is solid only
  between two published steps. Each step names its source record ("Source: Contract C-520801").
- Mini-map (work page): the place among its neighbours as a printed map — paper ground, the frame
  slightly lighter with a muted outline, neighbours as hairlines, the place in `--accent-soft`
  with a 2 px dashed `--accent` outline and its name; a pin is the 28 px stage-coloured circle of
  the big map with the work-type glyph and a white ring; a road is a 4 px stage-colour line with a
  white casing. Bangladesh in small at the top right with the district filled. Fixed 8:5, so
  nothing moves when it arrives. "Place not stated" has no map at all: a dashed panel that says
  so and names the office's district.
- Share card (1200×630, light theme always): a 14 px stage-colour bar on the leading edge, the
  mark and name, the stage chip top right, the headline up to 3 lines (shrinks, then shortens by
  whole words, never inside a conjunct), place and precision, the value as the loudest number,
  the key date, a hairline, then the firm or office; the mini-map in a rounded paper panel on the
  right.
- Indicator note: calm, bordered, never red-filled; icon + one factual sentence + "how this is worked
  out" disclosure.
- Search overlay: on a phone the whole screen — back arrow, the box (16 px text, its own clear
  button), then results grouped under quiet small headings (places, works, firms, offices); each
  result a 36 px round icon (a work's in its stage colour) with a title and one or two muted lines.
  A shortcut to a filtered list and a tender number sit first on an accent-tinted icon. From
  1024 px a 34 rem panel drops from the pill over the map dimmed to 30% black. The words that
  matched are marked with `--accent-soft` behind the text (never bold, so lines never reflow), and
  a mark never ends inside a Bangla letter cluster. Before typing: recent searches with a remove
  button each and "this list stays on this phone", or what can be searched and three examples.
- Follow button: a toggle — soft "অনুসরণ করুন" with a bell, then outline "অনুসরণ করছেন" with a
  ringing bell. Once anything is followed, the page frame shows a bell with the count, linking to
  `/following`.
- `/following`: a short status (what is new, when last looked, "kept on this device only"), the alerts
  card, then places, works and firms, each in a quiet well (`--surface-2`) with its own unfollow
  button; what is new gets an accent "নতুন" mark, the new tenders or contracts as work cards, and a
  faint accent border, and comes first. Alerts card: one primary action ("নোটিফিকেশন চালু করুন");
  where alerts are impossible it says why instead of what they would do. Offices (network step 1)
  are a fourth group, after firms.
- Page header (network step 1, switch on; `src/components/page/PageHeader.tsx`): one for work,
  place, firm and office pages, in place of each page's title block. A muted kind word ("সরকারি
  কাজ", "এলাকা", "ঠিকাদার প্রতিষ্ঠান", "সরকারি ক্রয়কারী অফিস"), the h1, one muted line of facts
  joined by middle dots (a dot stays with the fact after it, so a wrapped line never ends on one),
  then Follow and Share in one row with the follower count beside them (shown from 5 only), and the
  record line in caption size under it all. A place's key map sits beside the name.
- Now item (network step 1, `NowItemCard`): the stories pane's card, shorter. The work-type glyph in
  a 32 px circle of its stage colour, the kind in small bold ("নতুন টেন্ডার"), the accent-soft "আপনি
  অনুসরণ করেন" mark on the trailing side when it applies; the plain sentence with the date; the
  headline (the link to the story, three lines) and the official title muted; place and precision
  badge; the money with what it is; the office (building) and the firm (hard hat); Follow and Share
  at 44 px. A fold is the office with one sentence and the count, and "See the works" opens them in
  place.
- Pages to follow (network step 1, `Suggestions`): a heading with "সব দেখুন" / "See all" on the
  trailing side, then a row of 15 rem cards of one fixed height that scrolls sideways on its own
  (snapping; the pane never scrolls sideways). A card: kind with its icon, the name (the link), the
  reason as a muted number line, a full-width Follow. "See all" is a full-screen dialog on a phone,
  grouped Places, Offices, Firms, Works under way; Esc closes it and the focus goes back.
- Join sheet (network step 2, switch on; `src/components/join/JoinSheet.tsx`): a native `<dialog>`
  over a 40% black backdrop; on a phone a bottom sheet (top corners 1.25 rem, at most 92% of the
  visible height, lifted above the keyboard by `visualViewport`), from 640 px a centred card, both
  at most 28 rem wide. Header: back arrow (address and code steps), the title (focused on open,
  read aloud on each step), close. One step at a time: ways → address → code → name (new person) →
  area → passkey offer. Escape and the phone's back button close it (it pushes its own history
  entry); focus returns to the button that opened it. Fields 48 px with label, hint and the error
  under them; every button at least 44 px; one red answer line (`role=alert`) under the step. An
  empty answer or status line stays laid out (`empty:absolute`, never `display: none`), so screen
  readers hear it when it fills; on the area step the line is scrolled into sight. If the sheet's
  code cannot be fetched (twice), a small dialog says so with "Try again" and "Close".
  - Ways: under the title the ways line and, smaller, "Joined before? Use the same … to sign in";
    full-width buttons in the order mobile, email, "Continue with Facebook" (the blue "f", drawn
    inline; its lines right under it), then "or" and "Sign in with a passkey" as a ghost button with
    "If you made a passkey before" under its label, then the promise in muted text. A way not set up is absent, and the line under the title and the promise name only
    the ways set up; a way at its daily stop is shut with "closed today" under its label.
  - Code: the field is `inputmode=numeric autocomplete=one-time-code` and signs in at six digits
    (Bangla digits too); "Send a new code" counts down the minute. The preview code is drawn large
    and spaced under "Preview: no message was sent".
  - Area (`AreaChooser`, the same on `/me`): the helper line, the place on screen offered first as
    one focused tap, drawn as a button with a verb and a chevron ("{place} বেছে নিন" / "Choose
    {place}", "the place you were looking at on the map" under it; the filled green look only once
    chosen), a search field with results that say where each place lies ("কাপাসিয়া উপজেলা,
    গাজীপুর"), "Where I am now" beside the search inside its form (hidden while a search is typed)
    with SPEC's two lines under it before any tap (what is sent; "Only your latest position is
    kept…"), "Not now". After "Where I am now": the upazila (or city corporation) found and
    followed, the union or pourashava one tap away with "{place} stays in what you follow." under
    it, "Your position is stored (only the latest)…" under the place, then "Continue". Under the choice, "Keep my area
    where I am" as a 48 px switch (`role="switch"`), what it came to directly under it, then SPEC's
    line, then "আরও জানুন" / "More" (a `<details>`) folding the follow and battery lines. With the
    switch on and its place known, the step shows that place at the top in the switch's words ("এখন
    এখানে: …") and a primary "এগিয়ে যান" / "Continue" above "Not now"; the passkey offer then says
    "এখন এখানে", never "your area". Every position line tells the present state: a line about an
    earlier press goes when another control stores or deletes the position, and `/me`'s
    stored-position row changes at once (`position-said.ts`).
- Area and position on `/me` (two sections after the account, h2 like it): the area or "none" with
  Choose / Change (opens the chooser in place) and the switch; the position row says only "Stored,
  last sent <date, time>" or "No position stored", with "Delete it". Never the point.
- Ways list on `/me` (`WaysPanel`): each way two lines (its kind, then the shortened value, `dir=ltr`,
  Bangla digits in Bangla), then the passkeys with their dates. Remove asks once inside the row (no
  browser `confirm()`); with one way left there is no remove button and one line says why. "Add an
  email" / "Add a mobile number" open the sheet's address and code steps in the page; "Add
  Facebook" is the sheet's Facebook button.
- Delete account (`/me`, last section): a heading, one line, an outline "অ্যাকাউন্ট মুছুন / Delete
  account". The tap replaces it in place with SPEC's "what happens" sentence, what else goes, and
  "this cannot be undone"; then "Keep my account" (primary, focused) above "Yes, delete it now"
  (outline). Escape keeps the account. After deleting, `/me` reloads signed out with one line, once.
- Offline notice: says only what is true — "ইন্টারনেট নেই — ৩ ঘণ্টা আগে সংরক্ষিত তথ্য দেখানো হচ্ছে"
  for a saved copy, else just "ইন্টারনেট নেই". The page for a page never saved lists what is saved.
- Read aloud: an outline button "পড়ে শোনান" / "থামান" beside follow and share; absent when the device
  has no voice for the language.
- Skeletons mirror final layout; no spinners except inside buttons.
- Empty states say what is true and what to do next ("এই ইউনিয়নে এখন কোনো খোলা টেন্ডার নেই। উপজেলার কাজ দেখুন →").

## Motion

View Transitions for card → page and place → place (**not built yet**: see "Layout"); sheet and filter
panel spring (critically damped, ~300 ms); chips and buttons 120 ms. Nothing loops. All motion is off
under `prefers-reduced-motion`, except the two 120 ms fades round 2 asks for in its place (panes and
story parts; `globals.css` keeps them in the base layer, where the global rule lives).

## Words

Short sentences, everyday Bangla, active voice. "টেন্ডার খোলা" not "দরপত্র আহ্বান প্রক্রিয়াধীন". Money always with
unit. Dates as "১২ জানুয়ারি ২০২৭ · আর ৩৪ দিন" — on cards too, full month names. "মানচিত্র", not "ম্যাপ";
"এখনো", not "এখনও". A place DeshMap could not read is "স্থান জানা নেই / Place not known": it says
DeshMap could not tell, never that the records are silent (they often name an office or a city). English is a full translation, not an afterthought.
Glossary (stage, precision, work-type, indicator names in both languages) lives in `src/lib/i18n`.
A person who sent something is "a citizen" / "একজন নাগরিক" (never "user" or "visitor"), and what they
say is said as theirs: "a citizen says this is", never "this is".
Network step 1: the left pane is "ফিড" / "Feed" (with the switch off, "গল্প"); its tabs "এখন" / "Now"
and "সব কাজ" / "All works". An end date passed says the date and "নথিতে কাজ শেষ হওয়ার খবর নেই" / "The
record does not show the work as finished", never late or delayed. Pages say they are "made from the
public record" and that the office or firm "does not run it". A count of people is "অনুসরণকারী {n} জন"
/ "{n} followers", from 5 only; a reason for a suggestion is a number from the record, never people.
Network step 2: the sheet's words are the `join` namespace (`src/lib/i18n/messages/{bn,en}/join.ts`,
sent only with the sheet's chunk), the Feed's join line `now.join.*`, `/me`'s ways `contrib.me.way*`,
the console's `admin.signup.*`. The words that are part of a rule are SPEC "Words on screen" of
`docs/specs/network-2-sign-up/SPEC.md` §5, used as written. The two position buttons are
`contrib.position.whereNow` and `contrib.position.keepHere`, which Privacy also names: change them
together. One word list for everything sign-up shows (the sheet, `/me` with the switch on, the
sign-up parts of Privacy and Terms, the console; C17): ঢুকুন / ঢুকে আছেন / বের হোন / ঢোকার কোড /
ঢোকার উপায়; ইমেইল (never ই-মেইল); সবশেষ; ঠিক, except "সঠিক অবস্থান" for the exact position;
Facebook in Latin letters; the account page is “আমার পাতা” / “My page”. Privacy and Terms keep their
দেশম্যাপ. A screen also seen with the switch off keeps its words there and takes a new key when the
switch is on. An answer that has an account is never told apart from
one that has none until the code is right.

## Performance budget

First load on the map route ≤ 170 KB JS (gzip) before the map library, which loads after first paint;
LCP ≤ 2.5 s on a throttled 4G mid-range phone; no layout shift when the sheet content arrives; fonts
subset and self-hosted; images lazy, sized, WebP/AVIF. Inter's stand-in while it loads is sized to it
for the fonts phones and computers have (Roboto, Arial/Liberation Sans: `globals.css`), so English
pages do not jump when it arrives. Every part that loads on demand goes through `partOr`
(`src/components/ui/lazy-part.tsx`): code that cannot be fetched gives a toast, never the error page;
the map route fetches its panels' code once idle, so the service worker has it for an offline visit.
`src/app/error.tsx` is the styled error page; there is no `global-error.tsx` (it would cost every page
0.8 KB of the budget, and the root layout reads only cookies and fixed words).

Charts follow one system (same tokens, direct labels, no legends where a label will do).

## Charts (`src/components/charts`)

- No chart library: HTML bars and small SVG, on the colour tokens, so both themes come for free.
  Every figure is printed as text next to its mark; every chart has the full numbers one tap away
  (a table or the list beside a map).
- **One hue for amounts:** the accent. Ranked lists and columns are accent bars on a `--surface-2`
  track. Emphasis, not rainbow: in the year chart the chosen year is full accent, the others
  quieter, the running fiscal year lighter still and labelled "so far".
- **Stages** keep their own colours (thin segmented bar + one row per stage with its icon); the
  only other categorical colour in charts.
- **Choropleths:** up to 5 quantile steps of the accent mixed into `--surface-2` at 40/55/70/85/100%
  (the lightest clears 2:1 against the page in both themes, tested); none = `--surface-2`, no
  figure = hatched; legend = the ramp between the smallest and largest figure. Shapes are
  separated by a 1 px line of the page colour.
- **How exactly works are placed:** an ordinal ramp of `--river`, exact in full ink, vaguer lighter
  (100/86/72/58/44%), not placed in grey.
- Columns ≤ 24 px with a 4 px rounded top; bars 8 px; hairline baseline; no axes or gridlines — the
  highest column carries its value, the readout the chosen one. Labels under columns thin out
  evenly on a phone (the current year always labelled).
- Text never takes a series colour; the hue sits on an icon or swatch beside it.
