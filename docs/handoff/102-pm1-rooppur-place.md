# 102 · PM1: Rooppur nuclear plant works in the right upazila

Branch `pm1-rooppur`. Builder session, 25 Dec 2026. No migration; a full refresh is needed (corrected by the lead, 25 Dec 2026: not "from step 35").

## What was wrong

Not step 30. Step 35 (`35_sharpen.sql`) reads the award page's place of work and the lot's location. "Rooppur"
and "Ruppur" both normalise to one spelling, and only one place has it: Ruppur union of Bera (P3). Where the same text
also named Ishwardi upazila (P4), both rows were written and the finer, wrong one led the page. "Ishurdi" is
not a known spelling, so those texts gave the union alone.

## What was built

- `etl.names_rooppur_plant(text)` (`00_rules.sql`), 22 cases in `test_rules.sql`. True for RNPP, or Rooppur (any spelling,
  Bangla too) with nuclear / atomic power, NPP or Green City. False when the text says "Ruppur Union" / "UP" or names Bera.
- `35_sharpen.sql` rule 9: a pick of that one union, in a record whose location, title, project,
  organisation or office names the plant, becomes Ishwardi upazila. Another place the text names still counts.

## Measured (read-only copies of live rows, steps 35 and 40 old against new in throwaway databases)

- 34 records of 25 works leave Ruppur union (P3) for Ishwardi upazila (P4): Tk 149.5 crore. Nothing else changed in the
  2,289 records compared. The update looks only at picks of that union, and every record in the country
  that has one was in the comparison, so no other record can change.
- Of the 48 works listed in the union, 23 stay: 21 are Bera's own, and 2 are doubtful (below).
- The 36 title matches in Bera with no union were read: all are Bera's own works. None moves.
- Reader items: a place is part of `etl.loc_hash_basis`, but none of the 25 works has an item or an answer. 0 go stale.

## Where the card and the code disagreed

1. The cause is in step 35, not step 30.
2. The location text is read for the plant's name too. Several supply works name the plant only there.

## Not done

- 2 works stay in the union and probably belong to Ishwardi: a grid control room and a river port survey. Their texts name
  Ishwardi in spellings DeshMap does not know, and not the plant, so the card's rule does not cover them.
- Works with no place stay so: the rule never adds a place.
- `etl/try.sh` was not run (it needs the refresh lock), nor the full suites.
