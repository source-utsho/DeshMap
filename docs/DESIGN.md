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

## The map

- Basemap restyled to recede: paper-coloured land, soft river blue, roads as thin warm greys, labels in
  Bangla (`name:bn`, then `name` when it is in Bengali script, then `name:en` — never a third script
  such as Hindi or Burmese). In English: `name:en`, falling back to `name`. No POI clutter below zoom 14.
- Our data is the only strong ink. Selected place: 2 px accent outline + soft accent fill; unselected
  places: hairline boundaries.
- P1 pins: 28 px circle in the stage colour with the work-type glyph, white ring, small shadow. P2 road
  lines: 4 px stage colour with a white casing. P3–P5: **no marker** — a count chip sits at the place's
  label point ("৪২টি কাজ") and the place is shaded.
- Precision is drawn, not only written: exact = solid pin; road = line; area = shaded with a dashed
  outline and the words "somewhere in this …".
- Camera moves are eased and short (≤ 700 ms), never bounce, and respect reduced-motion (jump instead).

## Components

Card (work), stage chip, precision badge, money, date (relative + absolute), place breadcrumb, stat
block, comparison bar, mini-map, timeline (the story), indicator note, photo strip, empty state, skeleton,
toast, sheet, search overlay, filter panel, follow button, share button, language switch, offline banner.

- Cards: `--surface`, 16 px radius, hairline border, no drop shadow at rest; 12–16 px padding; a 3 px
  stage-coloured bar on the leading edge. The work card (`src/components/work/WorkCard.tsx`): headline
  (2 lines) · work-type icon, place and precision badge · value (with what it is: estimate, contract,
  allocation) and stage chip · the key date of the stage ("বন্ধ হবে …", "শেষ হওয়ার কথা ছিল …") · the firm
  (hard hat) or else the buying office (building). The whole card is one link.
- Pages other than the map share one frame (`src/components/shell/PageFrame.tsx`): a quiet bar with the
  mark and "back to the map", the language link, then the page at 42 rem.
- Timeline: vertical, one node per step, node in the stage colour, missing steps hollow and labelled
  "not published".
- Indicator note: calm, bordered, never red-filled; icon + one factual sentence + "how this is worked
  out" disclosure.
- Skeletons mirror final layout; no spinners except inside buttons.
- Empty states say what is true and what to do next ("এই ইউনিয়নে এখন কোনো খোলা টেন্ডার নেই। উপজেলার কাজ দেখুন →").

## Motion

View Transitions for card → page and place → place; sheet and filter panel spring (critically damped,
~300 ms); chips and buttons 120 ms. Nothing loops. All motion is off under `prefers-reduced-motion`.

## Words

Short sentences, everyday Bangla, active voice. "টেন্ডার খোলা" not "দরপত্র আহ্বান প্রক্রিয়াধীন". Money always with
unit. Dates as "১২ জানুয়ারি ২০২৭ · আর ৩৪ দিন". English is a full translation, not an afterthought.
Glossary (stage, precision, work-type, indicator names in both languages) lives in `src/lib/i18n`.

## Performance budget

First load on the map route ≤ 170 KB JS (gzip) before the map library, which loads after first paint;
LCP ≤ 2.5 s on a throttled 4G mid-range phone; no layout shift when the sheet content arrives; fonts
subset and self-hosted; images lazy, sized, WebP/AVIF.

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
