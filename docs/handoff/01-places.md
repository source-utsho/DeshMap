## Place spine: handoff

**Status: built, checked and live in `pub`.** `etl/places/run.sh` ran end to end twice (once with the warehouse export, once reusing it); all assertions pass, and deliberately breaking the build makes them fail.

### Deviations from the contract (all recorded in `docs/DATA.md`, new section "Places as built")
1. **Upazila and city-corporation outlines are the unsimplified COD-AB v03 ADM3 polygons**, not the shapes in `work_location_shapes.json`. That file is used only as the key from polygon to `area_id` (each of its 506 shapes pairs one to one with an ADM3 polygon). Its shapes were each simplified on their own, so they leave gaps and overlaps; the originals nest exactly.
2. **`place` has a `tier = 'national'` row (`BD`)**, because the brief asked for all 5,554 areas and §3 lists only six tiers.
3. **Extra columns on `place`:** `pcode_v03`, `outline_source`, `status`, `successor_id`. 29 rows are not `status = 'current'` (dissolved pourashavas, reclassified Dhaka thanas, duplicates); filter on it for live units.
4. **`name_en` is the COD-AB v03 name wherever the outline is from COD-AB** (Chattogram, Barishal, Bogura, Jashore, Shantiganj …). The warehouse spelling is kept as an alias. 50 pourashavas the warehouse calls "Paurashava Paurashava" are named after their upazila; the national row is "Bangladesh / বাংলাদেশ".
5. **`place_alias` has extra columns `source` and `tier`.** `alias_norm` is not unique across places.
6. **`dm_norm` uses `normalize()` (NFKD, strip marks) instead of the `unaccent` extension**, because `unaccent` is only STABLE and this function must be truly immutable.
7. **Low-zoom outlines are simplified by a shared-boundary method written in SQL.** The container's GEOS is 3.9, so `ST_CoverageSimplify` is not available.

### What exists

Files in `/home/deshloop/work/deshmap/etl/places/`:
- `run.sh`, `export.sh`, `shapes.py`
- `load_src.sql`, `load_src_finish.sql`
- `dm_norm.sql`, `dm_norm_test.sql`
- `build_place.sql`, `build_alias.sql`, `build_road.sql`
- `check.sql`, `swap.sql`

`docs/DATA.md` has the appended section only (102 lines added, nothing else changed).

| Table | Rows | Notes |
|---|---|---|
| `pub.place` | 5,554 | 50 MB; GiST on `geom`, `geom_z9`, `geom_z6`, `centre`; unique `slug` |
| `pub.place_alias` | 17,531 | pk `(alias_norm, place_id)`; prefix and trigram indexes |
| `pub.road` | 25,622 | one merged MultiLineString per `road_code`; 79,138 km |
| `src.lged_road_segments` | 383,280 | all segments, geometry column `geom` |
| `src.area` / `src.area_alias` | 5,554 / 13,137 | |
| `src.hdx_admin_unit` / `src.hdx_admin_population` | 6,357 / 617 | |
| `src.hdx_boundary_shape` | 5,160 | ADM4 only |
| `src.cod_ab_shape` / `src.engine_shape` | 579 / 506 | |
| `src.work_location_road` | 25,622 | |
| `src.places_union_match` | 4,675 | audit: method and confidence per match |
| `src.places_shape_unmatched` | 485 | audit: reason per unmatched shape |

Functions: `public.dm_norm(text)`, `public.dm_skel(text)`, `public.dm_bn_skel(text)`, all immutable and parallel safe.

Road segment geometry in the warehouse is jsonb GeoJSON LineString (59 MultiLineString), 5 decimals.

### Rebuild
```
cd /home/deshloop/work/deshmap
set -a; . ~/services/deshmap/deshmap.env; set +a
etl/places/run.sh            # default schema pub; pass another schema name to build there
```
- **Runtime:** 103 s including the export (export itself about 3 s); 98 s with `PLACES_SKIP_EXPORT=1`.
- **Order:** export → load `src` → `dm_norm` and its tests → build `*__build` tables → `check.sql` → swap in one transaction. A failed check leaves the old tables untouched and exits non-zero.
- **Export:** `lock_timeout` 15 s, 4 tries 2 minutes apart, and a failed export never replaces a good file.
- **Checks alone:** `docker exec -i deshmap-pg psql -X -q -v ON_ERROR_STOP=1 -v schema=pub -v suffix= -U deshmap -d deshmap -f - < etl/places/check.sql`
- `etl/refresh.sh` already calls `etl/places/run.sh` with no argument.
- **The swap uses `DROP TABLE … CASCADE`** on the old `place`, `place_alias` and `road`. Views or foreign keys that other `pub` tables hold on them are dropped and must be re-added by their owner.

### Measured

| Tier | Rows | With outline | Without | Current | Current with outline |
|---|---|---|---|---|---|
| national | 1 | 1 | 0 | 1 | 1 |
| division | 8 | 8 | 0 | 8 | 8 |
| district | 64 | 64 | 0 | 64 | 64 |
| upazila | 515 | 495 | 20 | 503 | 495 |
| city corporation | 13 | 12 | 1 | 13 | 12 |
| pourashava | 342 | 297 | 45 | 330 | 294 |
| union | 4,611 | 4,378 | 233 | 4,606 | 4,373 |

- **Upazilas without outline:** 8 created after the outlines were drawn, 10 reclassified Dhaka thanas, 2 duplicate rows. The city corporation without one is Bogura (declared 2026).
- **Nesting:** upazila ⊂ district ⊂ division is exact (zero area outside) at `geom`, `geom_z9` (about 55 m) and `geom_z6` (about 440 m). No two upazila outlines overlap at any of the three, and no two union outlines overlap.
- **Child inside parent:** the interior point of every outlined child lies inside its parent, at all tiers.
- **Known coordinates:** 30 spots all fall in exactly the expected upazila or city corporation; 10 of them are also checked at union level.

**Union match rate** (current unions with outline): 94.9% overall.

| Division | Unions | Pourashavas |
|---|---|---|
| Barishal | 95.2% | 88.5% |
| Chattogram | 92.7% | 86.2% |
| Dhaka | 94.5% | 85.7% |
| Khulna | 98.3% | 97.3% |
| Mymensingh | 95.7% | 88.9% |
| Rajshahi | 96.1% | 91.8% |
| Rangpur | 95.4% | 87.1% |
| Sylhet | 92.9% | 90.0% |
| All | 94.9% | 89.1% |

- **Shapes matched:** 4,675 of 5,160.
  - 4,525 by exact normalised name inside the containing upazila.
  - 101 by other high-confidence rules: word order or spacing, the only pourashava of the upazila, English and Bangla romanisation both agreeing.
  - 49 at `medium` confidence: near spelling, Bangla-only or English-only skeleton, name in brackets, council website name, and 10 where the parent upazila has no outline.
- **Shapes not matched (485):**
  - 285 city wards and 39 old unions inside city corporations, none of which are in the place list.
  - 87 whose union the warehouse files under a different upazila than the one the shape lies in.
  - 72 with no union of that name.
  - 2 outside every outline.
- **Precision evidence:** the P-code derived for a match agrees with the warehouse's own P-code in 364 of 364 cases where both exist, and the 10 union-level known spots are right. I did not hand-audit a random sample.

**Aliases:** 17,531 rows over all 5,554 places. By source: name 11,039; joined 1,855; respelling 1,477; website 1,291; short 755; alias 357; warehouse 300; direction 299; cod_ps_2020 82; outline 74; acronym 2. `check.sql` asserts that old and new spellings in both scripts find the right district (34 lookups).

**`dm_norm`:** about 4.4 µs per short name (383,280 road names in 1.7 s). `dm_norm_test.sql` holds 40 must-collide pairs, 28 must-not-collide pairs, 9 exact outputs, an idempotency check and 15 skeleton cases; a negative control fails as it should.

**Roads:** 25,622 of 25,622 wanted codes built.
- 25,613 have an upazila and district; 9 lie outside every outline.
- 16,640 have a name; the rest are blank in the source.
- 4,257 touch more than one upazila (`upazila_ids[]`).
- **1,780 are flagged `scattered`**: the pieces under one code lie much further apart than the road is long, so the code looks reused in the source.

**Near-me lookup size** (GeoJSON FeatureCollection with id only; file not built):

| Content | Raw | gzip -9 |
|---|---|---|
| Upazila + city corporation, ~55 m, 5 decimals | 2.63 MB | 709 KB |
| Same, 4 decimals | 2.38 MB | 580 KB |
| Upazila + city corporation, ~440 m, 4 decimals | 0.55 MB | 132 KB |
| Unions + pourashavas, full, 4 decimals | 4.89 MB | 1.04 MB |
| Unions + pourashavas, ~440 m, 4 decimals | 2.04 MB | 376 KB |

Shared borders are stored twice in GeoJSON; an arc-based encoding should roughly halve the upazila file (not measured).

### Decisions worth knowing
- **`pcode` stays in the warehouse's 2020 scheme** (4/6/8/10 characters), so it still joins population and `area.pcode`. The v03 code is in `pcode_v03`. Matched unions get the 2020 ADM4 code.
- **`dm_norm` does not fold a/o/u, drop words or join words.** Renamings, short forms ("Bogura" for "Bogura Sadar"), joined forms ("Coxsbazar") and direction words (Dakshin/South) are alias rows with their own `source`.
- **Only DNCC and DSCC are added as acronyms.** RCC, BCC, CCC and the like are engineering words in tender text. Because doubled letters collapse, they normalise to `dnc` / `dsc`; the location matcher should skip `source = 'acronym'`.
- **The 87 misfiled unions were left without an outline** rather than re-parented. Giving them the outline would put a child outside its parent and disagree with `work_location`.
- **Slugs** follow district-upazila-union, divisions end in `-division`, and 3 genuine duplicates get `-2`.
- **`centre`** is `ST_PointOnSurface` rounded to 6 decimals. For the 2 outline-less upazilas whose P-code joins it is the COD-AB centre; otherwise null.

### Left or doubtful
- **Population** is filled for national, divisions, districts and 484 upazilas only. City corporations, pourashavas and unions have none, so per-person figures for the 12 city corporations need a source. For upazilas split since 2020 the figure covers the old, larger extent.
- **Warehouse spine defects I did not fix:**
  - Unions under the wrong upazila: Osmaninagar's under Balaganj, Purbadhala's under Netrokona Sadar, those of Lalmai, Eidgaon, Karnaphuli, Dasar and others under the upazila they were split from. They are listed in `src.places_shape_unmatched`.
  - 18 sibling pairs with the same Bangla name but different English names; one of the two names is wrong, and the outline follows `name_en`.
  - `name_bn` is still Latin text for 106 rows (37 pourashavas, 67 unions, 2 upazilas).
  - Shantiganj has the new English name but the old Bangla one (দক্ষিণ সুনামগঞ্জ).
- **Union outlines come from an older survey** (geoBoundaries / BBS 2015) than the upazila outlines, so they can spill slightly over upazila lines at high zoom.
- **The 49 `medium` matches** are plausible on reading, but a spot check by someone who knows the areas would be worthwhile.
- **`scattered` roads:** the threshold is bounding diagonal > 1.5 × length + 1 km. The map session should decide whether to draw them.
- **Website-derived aliases** (1,291) trust the warehouse's hostname-to-area mapping.
- **Not done:** no row is written to a `load_log` (not my table), and no near-me file was built, as instructed.