# 58 — Card K1b: a union office is a road end again

Branch `k1b-up-office-ends`, from `main` 67bc0b6 (K1 live). No migration, no pub swap, no deploy,
nothing written to `pub`, `pub_next` or the live `etl` (its `rules_md5` still matches pub). Rules
were loaded only into private schemas (`etl_k1` this branch, `etl_k1a` main's strict rules,
`etl_k1c` the pre-strict rules of 70a400b; each a sed of 00_rules.sql with
`check_function_bodies = off`), and step 52 ran three times on one private copy (`pub_k1`,
`bld_k1`); all dropped afterwards. Scratch: `~/records/deshmap-scratch/k1-road-named-lines`.

## What changed

- `etl.road_end_key` (00_rules.sql): a part naming a union, ward or pourashava is still no end,
  unless it also names the office building (`office`, `parishad`, `complex`, `bhaban`; অফিস, পরিষদ,
  ভবন; whole words of dm_norm's spelling). Such a part keeps its end with the admin and building
  words taken out: "Noapara UP office" → `noapara`, "Kurigram Pourashava Office" → `kurigram`.
  Stripping "complex" applies only inside admin parts, so "Health Complex" keeps its key and the
  other links of 1a do not change.
- test_rules.sql: 6 new cases both ways; one strict case reworded ("Union Parishad" is now an end).
  656 cases pass.
- docs/LOCATE.md method 9: the Ends rule and the K1b measurement.

## Measured (same copy, 23 Dec 2026)

| Rules | named links | drawn |
|---|---|---|
| before K1 review (70a400b) | 30,863 | 22,375 |
| strict (main 67bc0b6) | 27,203 | 20,328 |
| K1b | 28,776 | 21,143 |

1,018 of the 2,504 works the strict rule dropped come back; 222 strict-drawn works stop being
drawn (a regained office end adds a second road link); none moves road. Hand read of 20 returned
rows: 17 right, 2 partly, 1 wrong = 18/20 (bar 17). Of 10 drawn overall, 9 are right.

## Open

- The one wrong returned row: a title naming "Shabajpur UP" as the work's union and a hat elsewhere
  in the title. Same shape as "Salmara", now through the office end.
- RHD works (Z-codes, "Road Division") can be linked to an LGED road whose two ends are one place
  written twice ("Patgati (Tungipara)"). Not K1b's; worth a rule that a bracketed alias is not a second end.
