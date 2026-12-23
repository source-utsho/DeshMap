# 61 — Card K2b: cyclone shelters as a kind

Branch `k2b-cyclone-shelter`, from `main` 02f0e8c (rebased). Owner ruling 24 Dec 2026 ~00:50: add
cyclone shelters as a kind; "Government Office" stays out (the names are too vague). Nothing applied
to the live database: no migration, no `gz/run.sh`, no build. Dry-run in private schemas (`k2b_etl`,
`k2b_gzn`, `k2b_bld`, `k2b_pub`, `k2b_app`, and `k2b_base_*` for main's rules over the live gz;
dropped afterwards) over the live `pub`, after the hand refresh of 24 Dec (swapped 03:01). The
warehouse was not read; the gazetteer inputs are the 24 Dec export. The repository holds no
coordinates.

## What was built

- **Gazetteer** (`etl/gz/kind_rules.sql`, `build_feature.sql`, cases in `test_kind_rules.sql`):
  `gz_next.shelter_kind(name)`. NSDI "Cyclone Shelter" / "Cyclone Center" (and the layer's typos) is
  loaded: a shelter named after the school it stands in is the **school** (its kind and group); a
  name with a shelter word is `cyclone_shelter` (group `other`); any other name is not loaded.
  OpenStreetMap `amenity=shelter` is read the same way (no `shelter_type` in the export, so a bus
  shelter is `other`). The same-source duplicate-point step no longer lets a shelter row mark the
  school on its spot (in the first dry run it did, blocking schools and one live pin).
- **Method 3** (`etl/build/00_rules.sql`, `36_locate.sql`, cases in `test_rules.sql`):
  `etl.site_shelter_re` (cyclone shelter / centre, flood / disaster / multipurpose shelter, Asrayan
  Kendro, ঘূর্ণিঝড় / বহুমুখী আশ্রয়কেন্দ্র, সাইক্লোন শেল্টার); generic words (multipurpose, cyclone,
  disaster, IFAD, aided, EED, LGED, RCC, WASH, block, two, three, বহুমুখী, ঘূর্ণিঝড়) so a bare or
  numbered shelter has no core and never counts.
- **School-cum-shelter**: one row, the school's. "X GPS cum Cyclone Shelter" and "X High School
  Multipurpose Cyclone Shelter" are the school; "X Cyclone Shelter cum Primary School" is one
  `school_primary` row named X. A shelter phrase after a school in the same clause gives no row.
  `cyclone_shelter` matches only `cyclone_shelter` features. Nothing is counted twice.
- UI: `kind.cyclone_shelter` in bn and en (`src/lib/loc/how.ts`, test). docs/LOCATE.md (NSDI kinds,
  method-3 kinds). DATA.md: no column changed.
- The `00_rules.sql` change alters the etl rules fingerprint (the hourly update reloads the rules).

## Measured (dry run, 24 Dec 2026)

- **Gazetteer**: 322,762 features (live 321,211). NSDI shelter-typed rows loaded: 1,554 —
  `cyclone_shelter` 1,487 (421 with a name core; 1,068 `generic_name`), and as the school they
  stand in: `school_primary` 33, `school` 25, `madrasa` 5, `school_secondary` 4. OSM
  `amenity=shelter` (291, all `cyclone_shelter` before): 53 `cyclone_shelter`, 77 the school /
  madrasa / college they name, 161 `other` (bus shelters and the like). `duplicate_point` 711 (live
  669): the 48 more are all shelter rows on a school's spot; 6 school pairs are no longer duplicates
  (their cores now agree: "Anteheree Govt. Primary School" and "… and cyclone shelter").
- **Shelter points with a second list**: of 462 named shelter points (NSDI 419, OSM 43), 8 have a
  same-core point on the other list within 150 m.
- **Titles**: 5,081 step-36 titles have a shelter word; 2,232 give a row, nearly all a school's
  (`school_secondary` 1,117, `school_primary` 344, `madrasa` 205, `college` 131 …), and 2,849 give
  no row (bare or numbered shelters, roads to a shelter, passenger shelters,
  embankments "damaged by cyclone"). 58 records (40 production queries) read a named
  `cyclone_shelter`; **all 40 have no candidate**: none of the shelters a title names is in the
  gazetteer under that name (read one by one: "Gainakata IFAD Cyclone shelter", "Bhumihin Bazar
  Cyclone shelter", "Pirerchak Flood Shelter" …; the upazila's shelters are other names).
- **Method 3, K2b against main** (same pub, main's rules over the live gz): two-list A/B 3,032 →
  3,033 works; accepted (pins) 2,084 → **2,085 works** (3,811 → 3,813 records): 1 gained, 0 lost.
  The gained one has no pin or line today: "Bedkashi Government primary school" (OSM "Bedkashi Govt
  primary school and cyclone center", now a school, not a shelter; NSDI "Bedkashi Govt. Primary
  School"; 33 m) — right. **Shelter pins: 0** (`cyclone_shelter` two-list 0, one-list 0).
- **One-list A/B** (hints, not pins): 30,401 → 30,402 works; 13 works newly A/B, all schools,
  madrasas or a council (6 `school_secondary`, 4 `school_primary`, 2 `madrasa`, 1 `up_office`),
  e.g. "Paschim Uzantia Cyclone shelter cum primary school" → NSDI "Paschim Uzantia Govt. Primary
  School", "Char Salgram RNGPS cum Flood Shelter" → "Char Shalgram Govt. Primary School". One
  doubtful: "Uttar Shibpur Government Primary School" → OSM "Uttar Shibpur Community Primary School
  Cyclone Shelter" (government vs community school; one list only, so no pin).
- The 30-pin hand read the card asked for could not be done: there are no new two-list shelter
  pins. Read instead: the 1 gained pin, the 13 new hints and the 40 shelter queries (above).
- Checks: gz kind cases 56/56; etl rule cases 716 + 16 stage; fixtures (labels only) equal main's
  (site 186: one institution 148, right 142; precision 0.9530, recall 0.7802); unit tests 1,336.

## After merge (the location session)

1. `etl/gz/run.sh` (runs `kind_rules.sql` and its cases itself, swaps).
2. The build (step 36, the next nightly will do), then read the method-3 counts against the
   numbers above.

## Left out

- মুজিব কিল্লা / killa mounds, আশ্রয়ণ (Ashrayan housing), passenger / bus / visitor shelters,
  shelter homes; "Government Office" (owner).
- OSM `shelter_type`: not in the export; adding it changes `export.sh`, `load.sql` and DATA.md.
- Cores the rules read imperfectly (no pin depends on them): "H/S" kept in a core; "Cyclone Shelter
  ,Khajuria" (the place after a comma) has no core; "EED's Cyclone Shelter" gives core "ids"; a
  typo "Shool" stays in a core.
- **A core of only "new"** ("New Cyclone Shelter", 73 "New … Hospital" queries) is not generic,
  while "old" is. No pin of any kind rests on such a core today; adding "new" to
  `etl.site_generic_words` changes every kind, so it needs its own measurement.
