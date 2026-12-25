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
