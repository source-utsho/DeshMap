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

## For the reviewer

The fixture's markers lie at least 500 m inside their unions. Try a marker outside its upazila (`holdPoints` has unit tests only), and a work placed at an upazila
(P4), which the fixture does not have.
