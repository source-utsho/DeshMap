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
cases wholly off its area). A first strict rule (half the name on its area at every width, own spot
included) left out 84% of names: with no ring at all, only 24 of 118 upazila names fit their area at
their own label point on a phone. The lead's ruling (rule v2) is what is built:

- **Own spot.** Kept exactly as the map without a ring draws it whenever no ring is in its way, with
  no test of its shape. Like every small map, a name wider than its place may spill over the
  unshaded ground round it; a reader ties a name to the shaded area its middle sits on.
- **A moved name** may go only where, at every width in `MAP_WIDTHS`: (a) the middle of its box is
  inside its own shaded area (even-odd over every ring, `inArea`: holes are holes whatever their
  winding, parts count separately); and (b) no other shaded area of the map holds more of its 27
  points (9 across the letters × middle and 5 px above and below, `nameOnAreas`) than its own does.
  Unshaded ground does not count. The areas are read from the very paths the SVG draws
  (`outlineOf(a.path)`); a path it does not understand gives no area, so a name that must move is
  left out.
- **Order.** Of the allowed spots: the most of the name on its own area, counted at its worst width
  (the least count over all widths); then the nearer (distance at 326 px); then the first in the
  list. Spots clear of the frame's name, the inset and the other names are tried first; the earlier
  conditions stay (whole inside the picture, off every ring with air).
- **None allowed:** the name is left out (`null`); the caption names the place.
- **Spots tried:** beside a ring 3% and 6% to the side, a line at a time up and down from the own
  spot, and a 5% grid. 5.4 ms a map (median), 10 ms at the 99th percentile, 16 ms at most.

Measured with the reviewer's harness (re-made from the review's log; same 118 upazilas, 7,079 ring
points, `st_generatepoints(…, 60, 1)`, read-only), one spot serving every width:

| one-area maps, by width | 280 | 326 | 360 | 450 | 560 | 640 | 700 |
|---|---|---|---|---|---|---|---|
| left out | 26.6% | 26.6% | 26.6% | 26.6% | 26.6% | 26.6% | 26.6% |
| kept at own spot | 10.2% | 10.2% | 10.2% | 10.2% | 10.2% | 10.2% | 10.2% |
| moved, middle off its drawn area | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| moved, middle off its true outline | 49 | 31 | 30 | 29 | 29 | 29 | 34 |
| ring covers the name | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| wholly outside its area (reviewer's test) | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| mostly over unshaded neighbours (reviewer's test) | 838 | 669 | 547 | 279 | 103 | 97 | 94 |

Before the fix: 1,300 / 718 wholly outside at 326 / 640 px, none left out. The "true outline" row
is a name whose middle is inside the drawn shade but just outside the unsimplified outline (the
path is simplified to half a unit and rounded to whole units of 640). The last row is the spill
over unshaded ground the ruling accepts; at the own spot, main itself has 780 such cases at 326 px.

Two-area maps (each upazila with one touching neighbour in its district, both shaded and named,
the same rings; 14,158 names): left out 20.9%, kept at own spot 32.9%, moved 46.2%; moved names
with more of themselves on the other shaded area than on their own: **0 at every width**; ring
covers a name: 0. Names kept at their own spot (exempt by rule 1) with more on the other area:
214 / 128 / 34 at 280 / 326 / 640 px (1.5% at most). These are exactly where the map without a ring
puts them. Measured, not built (for the lead): holding the own spot to (b) as well brings that to
0 at every width for 0.3 points more left out on two-area maps (21.2%), and changes nothing on
one-area maps; it would make a two-area map with a ring stricter than the same map without one.

### Fix round 2 (review of 2c5a895)

- **Names on names.** The names that keep their own spot are worked out first (that depends on the
  rings alone) and every moved name keeps clear of them; the moved names go in an order of their own
  (by name, then position), so the result no longer depends on the order of the names. Reviewer's
  probe (A under a ring, B on a 41×41 grid round it): 424 overlaps at 2c5a895, 0 now, the same in
  both orders. Two-area maps (7,079 maps), the two names overlapping at 280 / 326 / 640 px: both
  kept at their own spots, as on main, 186 / 163 / 86 (main's; a follow-up card); involving a
  moved name 873 / 675 / 181 with the old "where that can be had" fallback.
- **No fallback (lead's ruling).** A moved name is placed only at a clean spot: clear of every
  other name, the frame's name and the inset, as well as rules (a) and (b), the ring and the edge.
  Without one it is left out. Measured on a scratch copy identical to what is built (not re-run on
  the commit): overlaps involving a moved name 0 at every width; left out 30.9% on one-area maps
  (was 26.6% with the fallback) and 30.5% on two-area maps (was 20.9%), the same at every width;
  kept at own spot 10.2% / 32.9%; moved middle off its drawn area 0; ring over a name 0; moved
  names with more of themselves on the other shaded area 0.
- **Speed.** `inArea` skips every ring whose box does not hold the point (exact: such a ring
  crosses the point's ray an even number of times). The largest real outlines as the small map
  draws them (the 8 upazilas with most points and most parts, alone and with their two largest
  siblings shaded, the 5 unions with most points and most parts, the 5 districts with most points
  in their division frame; 1,404 maps, read-only): 3.6 ms median, 13 ms at the 99th percentile,
  25 ms worst (measured with other jobs running). Drawn outlines stay under about 1,000 points
  because the path is simplified at half a unit. Synthetic: 400 small rings of 19 points 4 ms
  median, 9 ms worst; one ring of 6,000 points still 109 ms median, 160 ms worst (the ring box does
  not help a single ring); no real drawn outline comes near that size.
- **Not measured:** a map whose shaded area fills the whole frame (the closest case is three
  siblings shaded together), and the synthetic cases against 2c5a895.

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
