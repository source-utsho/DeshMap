# 65 — Card K7b: RHD lines, follow-up (`rhd_package`, `rhd_stretch`)

Branch `k7b-rhd-followup`, on `main` 741fe6b (K7, handoff 63). Nothing applied to the live database:
no migration, no build, no gate change, the live `etl` rules untouched (the rules were tried in
`pg_temp`). Both gates stay closed.

## What changed

- **Every km range is read** (`etl.rhd_km_ranges`, `00_rules.sql`). After a "ch" or "km" range the
  next ranges of the same list ("&", "and", a comma, a space) are read one at a time and take its
  unit: "km 12-15 and 22-25", "Ch: 15.300 to 23.000 & 39.900 to 43.000 km", "Ch. 0200 to Ch. 1000
  and 4050 to Ch. 4950", "ch. 8.280 to 8.320 8.720 to 8.765 km"; "Ch: 13+500 to Ch / 15+000" is one
  range. Four unitless digits are metres (`etl.rhd_chainage_m`: "Ch. 0000 to 0500" was dropped
  before). A list read only in part is `unclear`, so a work is drawn only when every range resolves:
  a figure whose unit cannot be told ("Ch 41 900m", "2500034850"), a range left right after one read
  ("… & 7+00 to 8+00"), two ends with a landmark between ("Ch.0000 Kajla to Ch. 7600"), an ordinal
  after "ch" is an ordinal ("Ch.302th P Km"), not a figure. The rows come sorted by km. The 20 km cap
  on the band total is unchanged. The step (`37_rhd.sql`) also refuses a record when a range of its
  list gives no piece of line (`rhd_segment_unclear`).
- **Short segments** (`rhd_segment_short`, new): a work on a segment drawn under half its chainage
  length (62 of 3,507; the km 0–9 segment drawn 1.3 km) is refused, whole or cut.
- **Nightly check agrees with the build** (`etl/check/reconcile.ts`): it sums the ranges the title
  gives, read again (≤ 20 km + 100 m a range for the clamp at road ends), instead of the span from the
  first to the last km, which a two-range title the build accepts could fail. New check: a work has
  at most one RHD line.
- **6a length checks**: title km in all over 1.5 × the package's chainage + 2 km, or km in the title
  and no chainage in the package, is `rhd_package_km_differs` (a garbled "km 0-999" no longer
  loosens the match); a package drawn under half or over twice (+1 km) its own chainage length is
  `rhd_package_length_differs` (new).
- **One work, one line** (`rhd_records_differ`, new): a work whose would-draw records of a method give
  different lines (another package, another road or km list) is refused, whichever record; records
  giving the same line give the same `work_place` row. A work 6a draws is not drawn by 6b, whichever
  of its records (was: the same record only). The step prints `works_both_methods`.
- **Road numbers** (`etl.rhd_road_nos`): N1 is never N10 (the digits run to their end; tests). A
  lower-case letter and a figure need a dash or no gap ("z-1034", "n-8", "z5857": 88 titles, all
  roads); with only a space ("r 5", "n 2") they are no road: the one such title in RHD's records is
  "yea r 2025", a split word. Capitals keep "R 211".
- Tests: 21 new cases in `test_rules.sql` (54 RHD cases pass in `pg_temp`). docs/LOCATE.md method 6.

## Reader, old against new (all 30,959 distinct RHD titles with km words)

Run in `pg_temp` against main's functions (titles only, no build). 2,527 titles read differently;
`unclear` 985 (was 483); titles with more than one range 14,429 (14,646: the partial lists now
`unclear`); road numbers changed on 1 title (a false "R2025" dropped). On one-road titles:

| change | titles | what it is |
|---|---|---|
| read → other read | 876 | mostly the same ranges in km order; the rest a first range now read ("Ch. 0000 to …"), "Ch 0700 KM" now 700 m, not 700 km |
| read → unclear | 350 | partial reads before: "Ch.0+00m to Ch.9+150m" was the point 9150, "Ch.0000 Kajla to Ch. 7600" the point 7600, "Ch: 69.300 - 69.590 …" a list with one part unread |
| none → read | 89 | four-digit metres ("Ch. 0000 to 1500") |
| none → unclear | 74 | space-split figures ("Ch 0 000 to 9 608"), "3+00 to 5+00" |
| unclear → read | 32 | years and ordinals no longer taken for an unread range |
| read → none | 2 | a figure glued to a word ("Ch. 47263of"), a truncated one |

Known wrong read left: "4.4930 to 4951" (a typo in the source) reads 4493–4951 m. The reader is
about twice as slow (30,959 titles in about 4 minutes in `pg_temp`, one pass in step 37).

## Dry run

Run 24 Dec after the 21:00 swap, on plain copies in scratch schemas `k7b_*` (`src.rhd_work_package`
677 rows, `src.rhd_road_line` 3,639, `pub.record`, `pub.place`, `record_place`, 26,915 gazetteer
landmarks), rules in `pg_temp`, step 37 with gates closed (rows added 0). All `k7b_*` schemas dropped
after; the `pg_depend` check finds nothing outside `pub`/`pub_next` that depends on `pub`.

| 6a `rhd_package` | records | works | | 6b `rhd_stretch` | records | works |
|---|---|---|---|---|---|---|
| **would draw** | **157** | **68** | | **would draw** | **18,184** | **9,140** |
| outside_division | 64 | 32 | | segment_unclear | 14,512 | 7,261 |
| km_differs | 21 | 8 | | no_road_no | 7,158 | 3,998 |
| road_differs | 20 | 10 | | km_too_long | 2,376 | 1,246 |
| not_drawn | 15 | 7 | | km_gap | 2,357 | 1,242 |
| outside_place | 13 | 6 | | outside_place | 2,312 | 1,180 |
| partly_drawn | 2 | 2 | | several_roads | 2,131 | 1,104 |
| length_differs (new) | 2 | 1 | | km_unclear | 1,746 | 961 |
| | | | | outside_division | 1,706 | 1,040 |
| | | | | road_not_in_layer | 1,647 | 888 |
| | | | | chainage_beyond_line | 875 | 457 |
| | | | | segment_short (new) | 752 | 374 |
| | | | | purchase | 260 | 130 |
| | | | | records_differ (new) | 16 | 6 |
| | | | | record_has_pin_or_line | 6 | 3 |

K7 (handoff 63) had `rhd_stretch` 18,348 records / 9,218 works and `segment_unclear` 15,380.
`works_both_methods` 29 (now drawn by 6a only).

**6a hand read, every would-draw row.** 157 records, 156 hits, 1 miss. The miss is T-1006875 (Z-6855):
the title lists parts of km 1–26, and RHD's package gives 0–26 as one range, so the line covers
about 10 km of gaps. **All 157 rows are K7 tuning rows** (84 round 1, 73 fresh read). No other
package row would draw, so this is no held-out test of the 97% bar.

**6b hand read**, 200 records by `md5('k7b-km-20261224:' || record_id)`. It leaves out all 375 K7
rows (round-1 seeds `k7-km-20261224`, `k7-pkg-20261224`; fresh-read seeds `k7-km2-20261224`,
`k7-pkg2-20261224`). Result: 197 hits, 3 misses.
- C-883092, N-2 25th km, Narayanganj division: drawn in Narsingdi Sadar, 480 m past Araihazar (the
  band is 375 m).
- P-984580, N-2 40th km, Madhabdi bus stand: drawn 1.6 km from Narsingdi Sadar (the band is 600 m).
- T-882164: km 0.3–0.8 of R-812's Mawa link road, drawn at the Fatullah end of R-812.

How a row was judged: is it the road the title names, is every km range read right, and does the
drawn upazila agree with the places in the title and the office district. For 9 doubtful rows I
measured the distance to the named upazila. A hand read cannot place a line within a km.

**Landmarks** (LOCATE.md calibration): 154 landmarks, median 424 m, **64.3% within band** (K7:
159 landmarks, median 427 m).

**6a thresholds.** On would-draw rows, drawn length ÷ RHD's chainage length is 0.74 at the lowest,
0.92 at the 5th percentile, 1.00 at the median and 1.03 at the highest. That is far from the 0.5 and
2× bounds.
- `length_differs` refuses only Z-1441, which is drawn 8 m long for 7.5 km of chainage. That is a
  right refusal.
- `km_differs` refuses 8 works. 6 are right refusals: the package covers the whole road, or its km
  fall outside the title's.
- 2 works are refused although their lines look right:
  - N-705: "0+00 km (p) to 09+454" is read as `unclear`, so refusing it is the safe outcome.
  - N-6: the title gives km 158 to 189, partly, a 31 km envelope; the package's 7 km of parts lie
    inside it. The 1.5 × + 2 km rule refuses it.
- Cost: 6 records. No wrong line gets through.

**Step 37 speed fix** (`37_rhd.sql`). The `rhd_rec (record_id)` index is now built before the update
and analysed after it. Built after the update, it was marked `indcheckxmin`, and no query could use
it while an older transaction stayed open (here, a gazetteer build). The gap check then scanned
`rhd_rec` once per range, and step 37 hit a 600 s timeout. With the fix, the km judge takes 2 minutes.

## Open

- Gates stay closed. The gate run (`loc_gate_eval.sh`) is the coordinator's job.
- 6a has no held-out rows: every would-draw package row was read in K7. The 156 of 157 above is not
  independent of the tuning.
- 6b positions: only 64% of landmarks fall within band. The hand read checks road, km and upazila,
  not the metres. 2 of the 3 misses are on N-2 in Narsingdi, which looks like a chainage offset on
  that road in RHD's layer.
- A title on a link or old-section road of a numbered road ("R-812 Mawa link road") is drawn on the
  main road. Not handled.
- Reader: "0+00 km" (two-digit metres) reads `unclear`, and "4.4930 to 4951" is misread.
