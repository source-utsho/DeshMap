# 100 · AH7: "about here" on the work page, the story and the preview (off)

Card AH7 of `docs/specs/about-here/PLAN.md` (A7, the texts of A11, the words of A4). Branch
`ah7-work-page`. Builder session, 25 Dec 2026. No migration, no new address.

## What was built

- **Words:** `loc.about.*`, Bangla and English, as PLAN 7b.
- **Work page:** a second line under the unchanged badge; on the small map a dashed 18 px ring in the
  stage colour with a disc of 1 km; the block `AboutHere` in place of the place hint; a "how we know
  where" sentence for each institution.
- **Story and the map sheet's preview:** one place line, `AboutPlaceLine`, with the lists' credits.
  AH6 needs no words of its own for A4: `aboutPlaceFacts()` in `story-facts.ts` gives them.
- **Rules with tests:** `aboutName`, `aboutKind`, `aboutDetails`, `aboutLead`, `aboutLine` (`how.ts`);
  `discRadius`, `ringAt`, `holdPoints` (`minimap.ts`).
- **The small map's frame** grows to hold a marker outside it. Such a drawing is not remembered: it is
  one work's, not the place's.

Every screen asks `getAboutForWork()`, which is empty unless `aboutSource()` is not `none`. A work with
a pin or a line is not asked about.

## How it is known

- `e2e/about-work.spec.ts` (`E2E_ABOUT=1`): Bangla and English, light and dark, a work with one
  institution and one with two, on the three screens.
- `e2e/about-off.spec.ts` now also opens the story and the preview with the switch off.
- Unit tests beside each rule.

## Where the plan and the code differ

- The third link of the block is the page's own source link (`SourceLink`, shared with the list of
  records), to the work's own record; without an address it goes to that list.
- `{list}` opens a sentence in `about.lead`, so its first letter is made a capital there.
- `AboutMark` gained the union's and upazila's Bangla names, which step 65 stores.
- `src/app/page.tsx` had to change (two lines): it hands the preview its markers.
- The 1 km disc is drawn only where it is larger than the ring (lead's rule, 25 Dec 2026). Where it is
  smaller, as on a phone's upazila map, the ring alone is shown, which is honest at that scale. Nobody
  should enlarge the disc beyond 1 km (`discWidth`).
- A ring never covers a place's name: the name moves (`minimap-label.ts`). A map without a ring is as it was.
- The story's sentence speaks of no mark (`loc.about.howNoMark`), as its map has none.

## Fix round 1: a name stays on its own place (25 Dec 2026)

The reviewer found that a name giving way to a ring could land on a neighbour's ground (18% of phone
cases wholly off its area). Now:

- **Rule.** A spot is allowed only if the name sits on its own shaded area at every width in
  `MAP_WIDTHS`; the nearest allowed spot wins, all earlier conditions stay; if none is allowed the
  name is left out (`null`), never put off the area. The own spot is judged by the same rule.
- **"On its area" (`onArea`).** The middle of the name's box is inside the area, and at least half of
  27 points spread over its letters (9 across, at the middle and 5 px above and below) are inside.
  Inside is even-odd over every ring (`inArea`), so holes are holes whatever their winding and parts
  count separately. The area is read from the very path the SVG draws (`outlineOf(a.path)`); a path
  it does not understand gives no area, and the name is left out.
- **More spots to try:** beside a ring 3% and 6% to the side, a line at a time up and down from the
  own spot, and a 5% grid (was 4 columns × 10%). 1.4 ms a map (median), 6 ms at the 99th percentile.

Measured with the reviewer's harness (re-made from the review's log; same 118 upazilas, 7,079 ring
points, `st_generatepoints(…, 60, 1)`, read-only):

| | before | after |
|---|---|---|
| name wholly outside its area, 326 px / 640 px | 1,300 / 718 | 0 / 0 |
| of those, mostly over a neighbour, 326 / 640 | 961 / 628 | 0 / 0 |
| mostly over a neighbour at all, any width | up to 2,655 (280 px) | 0 at every width |
| ring covers the name, any width | 0 | 0 |
| name left out | 0% | **84.0%** at every width (one spot serves all widths) |

**The left-out share is high, and that is the rule, not the search.** At phone width most upazila
names are wider than their upazila: with no ring at all, only 38 of the 118 have any spot where half
the name is on the place at every width, and only 24 at their own label point. Measured
alternatives, for the lead to choose from: keep the own spot when the ring is not in the way and
judge only moved spots (77.9% left out; the names still shown off their area are exactly the ones
main shows there); require of a moved name only as much of it on its place as at its own spot
(65.5%); the middle alone (26.6%, but up to 13% of names mostly over a neighbour on phones).

A map without a ring is unchanged: `placeNames` runs only when a ring is drawn, the new
`minimap-names.test.ts` checks that a no-ring name sits at its label point, and the HTML of 236 maps
(118 drawings from the extract, half with two areas, Bangla and English) is byte for byte the same
as before the fix.

**Not checked:** a browser (no dev server or Playwright in this round), Bangla name widths against
real glyphs, maps with three areas, and unions on an upazila map (the harness measures upazilas on
district maps only).

## For the reviewer

The fixture's markers lie at least 500 m inside their unions. Try a marker outside its upazila (`holdPoints` has unit tests only), and a work placed at an upazila
(P4), which the fixture does not have.
