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
