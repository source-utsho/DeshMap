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

DRY_RUN_RESULTS

## Open

DRY_RUN_OPEN
