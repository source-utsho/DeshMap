# 105 · AH2b: rule 6 tightened, a marker lies inside the work's place

Follow-up to AH2 and AH3 (handoffs 96 and 99, whose lines on a 2 km allowance this replaces). Branch
`ah2b-rule6` from main 72efb30. Builder session, 25 Dec 2026. No migration, no hash file.

## The ruling (the lead, 25 Dec 2026, before any read was drawn)

A marker's point must lie inside the outline of the work's finest place (union, pourashava or upazila), with no
2 km allowance. The page says "somewhere in this union" and shades it; a ring outside contradicts that. A
point outside gets no marker and the work stays shaded.

## What was built

- **`etl.about_rows`** (`00_rules.sql`): one new condition, `st_intersects` of the place's outline and the list's
  point. A point on the outline is inside; a place with no outline gets no marker. The outline decides, not the
  union or upazila id the gazetteer holds for the feature.
- **Rule 7 still counts the picks this refuses**, so the change can only take markers away, never add one.
- **Not changed:** step 37 and its 2 km for exact reader pins; and the same test in `about_rows` on the *record's* own best
  place, which says whether the readers' institution fits the record, not where a marker may stand. A
  marker can thus lie up to 2 km outside a union its record names, but only inside the work's finest place.
- **`etl/check/about.ts`**: the rule 6 check fails on any marker outside its finest place, now labelled "about-here
  markers outside the work's finest place, or far outside their record's".
- SPEC section 5 rule 6 and the PLAN's table of checks.

## What was measured

On a throwaway copy (live places, works and items, the readers' answers; dropped):

| | markers | works | NSDI | OpenStreetMap | DGHS |
|---|---|---|---|---|---|
| before | 15,405 | 15,195 | 13,267 | 1,081 | 1,057 |
| **now** | **15,364** | **15,154** | 13,230 | 1,077 | 1,057 |
| gone | 41 | 41 | 37 | 4 | 0 |

No marker was added or changed. The 41 lay up to 1,779 m outside, half of them under 191 m.

- `about.int.test.ts`: 35 of 35. A point about 9 m inside draws and 9 m outside does not, for a union, a pourashava and
  an upazila. The new cases failed before the change. The check fails on an outline 9 m short of its marker at each
  tier, and on a place with no outline.
- `reconcile.ts --only aboutHere` on the copy, gate closed: 0 bad rows on the new markers; on the old ones one ABOUT-HERE
  line with the 41.

## Not done

- The real build with this rule has not run. The other steps of `reconcile.ts` were not run; they are unchanged.
