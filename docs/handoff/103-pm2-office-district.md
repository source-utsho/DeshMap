# 103 — PM2: the office's district taken as the work's district

Measured on the live copy of 25 December 2026, read-only. The real titles and the work lists stay out of the
repository, in the card's private scratch folder. Crore = taka 10 million, by `pub.work.value_taka`.

## 1. Why the eleven works were in the wrong district

None came from step 35 (sharpening), where card PM1 found its fault. All rest on rows of the warehouse
(`src.work_location`), judged in step 30 and joined in step 40.

| Works | Evidence shown | What happened |
|---|---|---|
| 5 | `office_district_road_name` | The warehouse read the right upazila (4 works: one or two of them; 1 work: one of two districts) from the road's name. Step 30 refused it (`place_name_only_in_road_name`), because it lies outside the office's district. Step 40 then fell back to the office's district. The office is a zone or a circle, so the fallback was wrong and the refused reading right |
| 2 | `office_district_in_text` | The zone office's district is "in the text" only as the first end of the road's name. Step 30 tests a name against road names only outside the office's district, so this was never tested |
| 1 | `office_district_in_text` | The district is in the text only inside the name of the office ("under … Zone, X") |
| 1 | `upazila_in_text` | The road names three upazilas. The two outside the zone office's district were refused as a road's ends; the third, inside it, was not tested and stayed |
| 1 | `district_in_text` | A railway division: "Divisional Engineer, X" names where the engineer sits, not where the line is |
| 1 | `named_district` | Other: a project in six districts, the title says which one this package is in; the warehouse took another of the six |

In 9 of the 11 the buying office is a road zone or circle and **the title names the road division**
("under X Road Division"), which is the right district in all 9 (two divisions, two districts, in 2 of them).

A twelfth, added later (`office_territory`): a grid maintenance division, placed in the upazila where eight of its
other contracts lie. The office's territory is not one upazila. The award's typed location names the right area,
but it gave no place of its own.

**So a worse row did beat a better one here too, but in steps 30 and 40:** the right finer row was refused, and the
office's row took its place.

## 2. How many works rest only on the office

Works whose every placed row (P1-P5) is an office row. *Office only*: `office_territory`,
`office_territory_district`, `office_upazila`, `office_thana`, `office_district_road_name`. *Name in text*:
`office_district_in_text`, where the text does hold the office's district's name (often as the office's own name).

| Office kind | Office only: works | crore | of them with an upazila | crore | Name in text: works | crore |
|---|--:|--:|--:|--:|--:|--:|
| zone | 670 | 9,395 | 278 | 20 | 2,923 | 7,130 |
| circle | 440 | 1,835 | 255 | 70 | 391 | 3,001 |
| railway division | 1,301 | 214 | 1,301 | 214 | 125 | 22 |
| railway region (chief engineer, east / west) | 176 | 30 | 176 | 30 | 273 | 328 |
| railway, other | 178 | 27 | 178 | 27 | 3 | 0 |
| a city's own zone (water, power, tax, economic zone) | 372 | 694 | 372 | 694 | 270 | 329 |
| division (road, public works, water, power) | 26,817 | 15,081 | 15,582 | 4,868 | 88,722 | 29,694 |
| district office | 4,286 | 3,647 | 10 | 4 | 13,304 | 7,379 |
| upazila office | 31,311 | 13,869 | 31,215 | 13,817 | 506 | 144 |
| project office | 3,138 | 7,237 | 1,236 | 6,589 | 662 | 3,734 |
| other (councils, colleges, headquarters) | 18,527 | 15,678 | 16,607 | 13,221 | 20,014 | 9,390 |

Titles that point elsewhere:

| Office kind | Title names another district (office only / name in text) | crore | "X Road Division" of another district (office only / in text) | crore |
|---|--:|--:|--:|--:|
| zone | 396 / 192 | 9,240 / 4,449 | 334 / 104 | 8,672 / 2,167 |
| circle | 182 / 136 | 1,720 / 1,042 | 162 / 49 | 1,534 / 601 |
| railway division and region | 12 / 48 | 9 / 34 | 0 | 0 |
| division | 806 / 6,483 | 669 / 4,788 | not measured | |
| district office | 32 / 152 | 14 / 65 | 0 | 0 |
| upazila office | 468 / 8 | 183 / 3 | not measured | |
| project office | 26 / 48 | 116 / 151 | 0 | 0 |
| other | 238 / 430 | 214 / 189 | 0 | 0 |

"Names another district" counts any word of the title that is a district's name, road ends included; it is an
upper bound, not a count of errors (a road from X to Y names Y in X's own division). The strong sign is the
second pair: **649 works, 12,974 crore**, bought by a zone or circle, whose title names the road division of another district.

The office kind is read from the office's name and organisation (`etl.office_area_kind`). Education Engineering
"zones" are district offices and are counted as such.

## 3. Rules

### (a) Built: the road division in the title beats the zone or circle

`etl/build/40_work_place.sql`, after the fallback to the office's district. For works of a Roads and Highways zone or
circle whose title names a road division, the office's rows outside the division's district go, and so does a place
in the office's district that the text names only in a road's name. The division's district takes their place (P5,
evidence `office_division_in_title`; two divisions, two districts). A work with no place at all gets that district too.
Functions, with 52 cases on invented titles: `etl.named_office_divisions`, `etl.office_area_kind`,
`etl.only_in_road_name`.

Run on a copy of the live rows of all zone, circle and railway works, in a throwaway database:

| | Works | Crore |
|---|--:|--:|
| Titles of such offices with a division read | 3,260 | |
| **Move** | **913** | **18,892** |
| - the 649 of section 2 (all 649 move) | 649 | 12,973 |
| - other works with a wrong office-district row | 115 | 2,839 |
| - had no place at all, gain a district | 149 | 3,079 |
| Stay: already in the division's district | 1,756 | 35,965 |
| Stay: have a pin, a line or a union | 415 | 9,358 |
| Stay: there, and another place by the text's own words | 114 | 3,686 |
| Stay: another district by the text's own words only (not looked into) | 62 | 1,351 |

- **No work loses a district.** In the first version 763 leave one district's page for another's, and one drops only a second place.
  14 stand in two districts. 104 (2,583 crore) had an upazila of the office's district and have a district now.
- Of the eleven works of section 1, the nine of road zones and circles come out in the district the auditor gave.
  The railway work, the six-district project and the twelfth work are not touched.
- **Reader items: 0 go stale.** Step 36 builds the items before step 40, from `bld.record_place`, which does not change;
  and no moved work has an item today (the lookup finds 26,004 items elsewhere).
- Check against other readings of the same titles: the division's district agrees with 645 of 650 districts read in the
  text, 60 of 60 districts of the lot, 21 of 22 of RHD's own package drawings.
- **Names.** No district spelling belongs to two districts. Misspellings no alias has ("Nogaon", "DivisionCumilla") are not read: the work stays as it was. In the first version 154 titles of these
  offices match the search and give no name; part of them are road dividers. No live title of these offices has the
  Bangla form; it is read, with cases, but proved on invented titles only.

**The refused upazilas are not restored.** Asked for, built and measured: 542 of the 913 would get an upazila again,
482 of them in the 649. On 187 works of the same offices that have a drawn line in the division's district, the line
runs in 142 of the 242 upazilas the road's name gives there (59%); with one such upazila, in 93 of 136 (68%). A road
from X to Y, km 30 to 40, is often not in Y. The code is on branch `pm2-upazila-back` should the lead want it.

**After the review (the table above is the first version, 913 works).** The reviewer found that "under A & B Road
Division" gave only B: 11 works, 321 crore. Now read: "A & B", "A and B", "A, B & C", "Road Divisions", Bangla ও and
এবং, each name a known district; also "Roads & Highways Division X", "সড়ক বিভাগ ফেনীর", and Dohazari as Chattogram's
second road division. The same check showed a second gap: of two divisions named, a work that already stood in one
district did not get the other, while the hourly update gave both. The night now adds it. First version against this one, on the same rows:

| | First version | Now |
|---|--:|--:|
| Works that move | 913 | 949 |
| Crore | 18,892 | 20,038 |
| Of them had no place at all | 149 | 159 |
| Works in two districts or more, among those that move | 14 | 51 |
| Works that lose a district | 0 | 0 |

47 works differ between the two: the 11 (all 11 now have both districts), 26 that keep their place and gain the second
division's district (987 crore), and 10 of Dohazari that had no place (160 crore). No other work changes.

**The hourly update has the same rule.** `etl/build/tenders.sql` has its own place logic, so rule (a) stands there too,
on the same functions: a new work of a zone or circle that no upazila phrase places goes to the division's district
at once. `etl/build/test_tenders_division.sh` runs both files as they are on eleven invented tenders in a throwaway
database: the same districts by the hour and by the night, also where the night finds the office's district. With the
old hourly file it fails on the five division cases. Until the first build after the deploy the functions are
missing and the hourly update places nothing by this rule. Limit: the night also has the warehouse's reading, so it can
still give a finer place, or a place the text names in its own words (62 of the 3,260 works stand only there).

### (b) Measured, not built on its own: a place named only as a road's end

Where the title names a division, (a) covers it. Without one: 254 works of zones and circles have such an
upazila in the office's district; 206 of them (3,844 crore) have nothing else and would fall back to the office's
district, itself the weak reading; 48 (807 crore) keep another place. None loses a district. A two-name road
("X-Y road") is kept on purpose by `etl.strip_road_names`; 186 works (346 crore) rest on one.

### (c) Measured, not built, for the owner: an office of several districts gives no district

After (a), works whose only place is the office's and whose text does not name the district apart from road and office
names. **They would drop from a district to nothing and leave its page and counts:**

| Office | Works | Crore |
|---|--:|--:|
| Roads and Highways zone / circle | 159 / 107 | 3,541 / 1,558 |
| Railway division | 1,256 | 209 |
| Railway region | 182 | 52 |
| Agricultural development corporation, circle | 255 | 70 |
| Coast guard zone | 132 | 14 |
| Rural electrification zone | 64 | 38 |
| Others | 22 | 5 |
| **All** | **2,177** | **5,486** |

887 of them (198 crore) are purchases, where the office's own place may be right. These counts put (b) before (c).

## Tests

`etl/build/test_rules.sql`: 16 stage cases and 1,237 others pass (throwaway database with the live schema, no rows).
`src/components/story`: 41 pass. Typecheck and lint of the touched file pass. The step 40 block ran on copied rows.

## Where this stopped

- Not run: steps 30-50 as a whole, `etl/check/reconcile.ts`, the full unit suite. The first full build with this must be read.
- No function for (b) alone or (c) exists. The railway work, the six-district work and the grid work have no rule.
- The seeded sample was made for (a) only: 50 moved works with title, old and new place, in the private scratch folder
  (`sample50_moved.csv`, `verdict` empty). It has not been read by a second person. (b) and (c) have no sample.
- Office kinds are read from names. `pub.work`'s office was used for the counts, the record's own office in the rule.
- PM1 is under this one, now in `main`.
