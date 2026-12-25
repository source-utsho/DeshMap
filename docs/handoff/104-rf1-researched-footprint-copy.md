# 104 — Card RF1: the copy of the researched footprints

Branch `rf1-copy` from `origin/main` at `1f83cdc`, `origin/main` bea70e1 merged in. Step "researched footprints"
(`docs/specs/researched-footprints/`), card RF1 of its PLAN. The warehouse table
`public.researched_footprint` (the sources lane's card S23) is copied into `src.researched_footprint`
at every full refresh, like `lgcrrp_scheme`. Nothing else: no build step, no gate, no migration, no
page. Nothing reads the copy yet (RF2 is the first).

## What was built

- `etl/export/researched_footprint.sql`: one plain COPY of 59 named columns, `where not held`, no
  join. The header comment lists what is left out and why.
- `etl/load/researched_footprint.sql`: the table in `src_next`; after the copy, a row that breaks a
  per-row check is left out and counted, and the whole file is refused only for a duplicate row id, a
  held row, a header that is not the column list, or more than 20% left out (section below); primary
  key `row_id`; index on `record_id` (PLAN decision 1: rows join by record).
- `etl/lib/objects.tsv`: the line, high-water `max(loaded_at)` (the reading checkpoint's load time; one
  value for the whole table at each reload).
- `etl/load/researched_footprint.test.sh`: the test (below).
- Docs: DATA §2 (one bullet), SOURCE "Other sources (round 2, R1)" (the table and its traps), PLAN
  §2 decision 11 and §3 (the column list as built: `source_host`, not `source_url`), SPEC §13 (the
  same, one phrase).

## Columns

**Copied** (the table's own order): `row_id, batch, work_id, record_id, record_tie_basis, tender_id,
package_no, tender_ids_all, package_nos_all, class, footprint_class, reader_kind, lon, lat, stated_as,
printed_decimals, list_name, list_id, km_from, km_to, source_type, source_host, quote_withheld,
reader_confidence, audit_quote, audit_ties, audit_position, audit_inside, audit_usable, held, retender,
coarse_kind, pt_upazila_id, pt_union_id, work_upazila_ids, pt_in_work_upazila, near_nsdi_m,
near_nsdi_id, near_dghs_m, near_dghs_id, near_osm_m, near_osm_id, near_overture_m, near_overture_id,
near_sitelist_m, near_sitelist_id, shared_point_n, near_admin_centre_m, line_crosses_work_upazila,
value_crore, best_precision_today, prepared_at, lon_num, lat_num, in_latest_file, first_loaded_at,
loaded_at, source_file_sha256, parser`. (`held` is copied although always false, so the load can
refuse a file where it is not.)

**Left out**, as the SPEC says: `tie_quote`, `label` (agreed with the sources lane), `audit_note`,
`quote_address`, `held_reason`, `licence_note`, `earlier_tender_or_package`, `pt_upazila_name`,
`pt_union_name`, the five `near_*_name`, `near_admin_centre_what`.

**Also left out, against the PLAN: `source_url`.** The SPEC copied it "to tell the document's kind;
never shown". Measured before the export (aggregates only): of 2,382 rows not held, 581 do not hold a
web address but a reader's words (417 "warehouse <table> <column> <id> (…)", 164 other text such as
"e-GP tender … (…)", up to 227 characters), the warehouse's person screen (S23 Amendment 1) explicitly
does not read this column, 3 values hold a mobile-shaped digit run and 1 a person-title word. So it is
unscreened free text that could hold a person's name. In its place the export computes
`source_host`: the lower-cased host name when the value is an `http(s)://` address (a `user@` part is
skipped), else empty (624 rows of 2,577 on the dry run, 47 distinct hosts). That is all PLAN decision
11 needs; `record_tie_basis` already says whether the tender id is in the address.

Checked against `CLAUDE.md`'s never-export list and DATA §2: no copied column holds a person, an
election item or an id number; the copied text columns are ids (place, road, list, OSM, Overture,
Wikidata, e-GP tender and package numbers) or codes. No column name matches the nightly's
excluded-name pattern (`excludedNames`, run against the dry copy: none), so `etl/check/` needs no
change (the model card LG1 changed none either).

## The load's checks

Changed before review on the orchestrator's word: the sources lane reloads this table several times a
day and may add a batch, a class or a list at any reload, and a refused file stops the whole nightly
copy of DeshMap for a side table. So **a row that breaks a per-row check is left out, never the
file.** A left-out row is not in `src.researched_footprint`, so it can never draw (the fail-closed
direction). The load prints one line per check, `researched_footprint: left out N rows: <check>: <up
to three row ids>`, then `researched_footprint: left out N of M rows` (as Postgres warnings, which
`dm_psql` lets through, into `$DESHMAP_EXPORT_DIR/log/<run>.load.log`), and appends the counts to the
table's comment: `… Left out at the load: {"rows": M, "left_out": N, "checks": {"<check>": n, …}}`.
The comment moves with the table into `src`, so the nightly can read it
(`substring(obj_description('src.researched_footprint'::regclass, 'pg_class') from 'Left out at the load: (.*)$')::jsonb`).

**Per-row, the row is left out:**

| Check | Rule |
|---|---|
| unknown batch | `batch` not `pilot` or `t1`-`t9` (S23 Amendment 2) |
| unknown class | not one of the six classes |
| unknown list | `list_name` not one of the contract's ten (empty allowed) |
| point without a position | `class = 'point'` with `lon_num` or `lat_num` empty |
| half a position | one of `lon_num`, `lat_num` set without the other (any class) |
| position text not a number | `lon` or `lat` (the reader's text) set and not `^-?[0-9]+(\.[0-9]+)?$` (0 real rows) |
| position outside the country box | any row with a position outside 20.5-26.7 N, 88.0-92.7 E (points and any other class) |
| km mark not a number | `km_from` or `km_to` set and not `^[0-9]+(\.[0-9]+)?$` |
| text in a code column | the 13 code columns (`record_tie_basis`, `footprint_class`, `reader_kind`, `stated_as`, `printed_decimals`, `source_type`, `reader_confidence`, `audit_quote`, `audit_ties`, `audit_position`, `audit_inside`, `coarse_kind`, `best_precision_today`) outside `[A-Za-z0-9_/-]` (no space: no real code has one, and a space let short words and names through; fix round) or over 24 characters (the warehouse's loader holds four of them to this already) |
| host name not a host name | `source_host` not a dotted host name `^[a-z0-9-]+(\.[a-z0-9-]+)+$`, or over 253 characters |

**The export's host expression (fix round).** `source_host` takes only a dotted host followed by the
end or one of `/ ? # :` (`'^https?://(?:[^/?#@ ]*@)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?:[/?#:]|$)'`, run on
the warehouse's Postgres with constants first). Before, "https://see the notice of …" gave `see`,
"http://<name>" gave the name and "https://a b@c.org/" gave `a`. On 25 Dec (2,755 rows not held then)
the new expression gives a host on 2,085 rows, the old on 2,088: 3 rows lose a fragment.

**Hard refusals of the file** (a fault of the file or of DeshMap's export):

| Refusal | How |
|---|---|
| duplicate row id | checked before anything is left out, naming up to three ids |
| held row | the export's own filter failed (`where not held`): a fault of ours |
| header not the column list | a column the load does not have: COPY refuses it. A column missing from the file would load as empty (refresh.sh's COPY names the file's own header), so until the copy is in, every column's default is a function that raises "the file has no column …"; the defaults and the function are removed after the copy |
| more than 20% of the rows left out | `left out × 5 > rows`: something is wrong with the whole file (exactly 20% still loads) |

**What a hard refusal does to the refresh, plainly: it stops the whole copy.** `load_object` fails,
`copy_stage` says "src is unchanged" and dies, so no `src` table is replaced, no build runs and the
site keeps yesterday's `pub`.

**Everything that stops the whole nightly copy for this object** (as the reviewer listed it):
- the four hard refusals above (duplicate row id, held row, header not the column list, more than
  20% left out);
- a NULL in one of the NOT NULL columns (14 by my count: `row_id`, `batch`, `work_id`, `class`,
  `quote_withheld`, `audit_usable`, `held`, `retender`, `prepared_at`, `in_latest_file`,
  `first_loaded_at`, `loaded_at`, `source_file_sha256`, `parser`; the warehouse declares them NOT NULL
  too) or a value the column's type refuses: COPY fails;
- a warehouse column renamed, dropped or changed in type, or the table missing: the export fails;
- a new batch, class or list name that makes up more than 20% of the file: its rows are left out, and
  past 20% the file is refused (one batch can be 43% of the table: t3 is 1,101 of 2,577).

`refresh.sh` has no way to mark an object as optional (checked: nothing
in `copy_stage`, `load_object` or `objects.tsv` does it), and per the orchestrator none is built here.
**Follow-up, what it would take:** a fourth `objects.tsv` field (`optional`); in `copy_stage`, a failed
optional load is logged and its table left out of the swap transaction (no `drop table src.<name>` /
`set schema` for it, so yesterday's rows stay), with a `src.load_log` row of status `kept` (the column
exists; `copy_stage` writes only `ok` today); `refresh.sh status` and the nightly show the age of a kept copy and
fail after N days; a test in the `refresh.test.sh` style. About an S card, touching the shared copy
path, so it needs its own review. **It should be done before tier 4** is loaded: a new tier is the
likeliest way past the 20% bound.

**"Exported = loaded" stays whole.** `load_object` compares the exported count with the count right
after the COPY, before the after-copy part runs, so the rows left out never enter that comparison and
the shared check is untouched for every object. The consequence: `src.load_log.rows_loaded` and
`rows_total` for this object are the rows copied in; `src` holds that minus the left-out count in the
table's comment.

**No row count is assumed.** The bounds are per row (the box, the km form, the closed lists, the code
form) plus the 20% share. The table grew from 2,443 rows to 2,638 (2,577 not held) while this card was
built, and every row passed.

## The test

`etl/load/researched_footprint.test.sh [deshmap_test_<name>]` (default `deshmap_test_rf_load`; creates
and drops that database, needs no settings file, about 20 s). It sources `etl/lib/common.sh` with a
throwaway settings file and runs refresh.sh's own `ddl_part`, `copy_in` and `load_object` (taken from
`refresh.sh` by name, so the test runs the real load path) on made-up files. 40 cases:
- the export names its columns, has `where not held`, copies none of the 16 left-out columns, and its
  columns equal the load's, in order (4);
- the export's host expression, taken from the file and run in the throwaway database: nothing for
  "https://see the notice of Mr X", "http://rahim", "https://a b@c.org/", a warehouse reference and
  "https://www.example.org page"; the host for four real address shapes (9);
- a good file of 5 invented rows loads, with its key and index, no default or helper function left
  behind, and "0 left out" in the comment (3);
- 14 per-row cases (bad batch t10 and tier3, a point east and south of the box, a line off the box, a
  point without a position, half a position, km `12+500` and `about 4`, class `area`, an unknown list,
  a sentence, words without punctuation, a name-shaped value and an over-long code in a code column,
  a host with a space and one without a dot, words in the position text): the bad row is left out,
  the 5 good rows load, the warning names the check, the count and the row id and holds no position,
  and the comment counts it (18);
- hard refusals: a duplicate row id, a held row, 3 bad rows of 14 (21%), a file missing the column
  `audit_inside`, a file with an extra column; and 1 bad row of 5 (exactly 20%) still loads (6).

With the `delete` of the left-out rows removed, 19 cases fail, so the cases test the checks. Every
value is invented (`t1:999000000000001:R1[0]`, positions 90.5, 23.5).

Trap found while writing it: `load_object` run as a condition (`if ( load_object … )`, `|| rc=$?` on
the subshell, or inside a function called from `if`) runs with `set -e` off and carries on past a
failed step to `touch .ok`. The test runs it in the background and waits, as `copy_stage` does.

## Measured (25 Dec 2026)

Aggregates on the warehouse before the export (2,443 rows, 61 held): every point had both numbers
and lay inside the box, no other class carried a position, every km mark (111) was a decimal number,
every `list_name` was one of the ten, every row id matched `<batch>:<digits>:R<n>[<i>]`.

**The dry run** (one export through `export_object`, the read-only command with a 2-minute statement
timeout, then `load_object` into the throwaway `deshmap_test_rf1_dry`, dropped after): export 0.2 s,
2,577 rows, 180 KB gzipped; load 0.8 s, 0 rows left out (the same file loaded again with the final
load: "left out 0 of 2577 rows"); 1.4 MB in the database. The warehouse then
held 2,638 rows, 61 held, 2,577 not held: equal to the export. All rows `in_latest_file`, one
`loaded_at` (13:44 Dhaka).

| Batch | Rows | Works | Usable | Usable, not re-tender, latest |
|---|---|---|---|---|
| pilot | 130 | 36 | 54 | 54 |
| t1 | 585 | 214 | 379 | 356 |
| t2 | 761 | 453 | 489 | 489 |
| t3 | 1,101 | 646 | 806 | 806 |
| all | 2,577 | 1,349 | 1,728 | 1,705 |

| Class | Rows | Usable | Usable, not re-tender, latest |
|---|---|---|---|
| point | 1,218 | 948 | 925 |
| line_by_id | 909 | 642 | 642 |
| outline_by_id | 162 | 119 | 119 |
| stretch_described | 189 | 7 | 7 |
| other | 66 | 12 | 12 |
| line_described | 33 | 0 | 0 |

(The SPEC's table of 2,017 rows for 976 works was the first load; tier 3 has grown since.) 1,354
distinct record ids. The live database was not touched (no read either: the refresh held the lock).

Checks run: `pnpm typecheck`, `pnpm lint`, unit tests (`src/lib/auth` without the settings file:
167 passed; the rest with it: 1,708 passed after merging `origin/main` bea70e1), `etl/refresh.test.sh` (passed; not touched),
`etl/load/researched_footprint.test.sh` (40 of 40, after the fix round).

## Not verified

- A real refresh with the new object (the orchestrator's, PLAN 6b step 1): the export and load were
  run through refresh.sh's own functions, not through `copy_stage` and the swap into `src`.
- That `record_id` resolves to `pub.record` (the PLAN measured 983 of 983 on the first load; not
  re-measured: the live database was not read).
- The nightly's count of `src.researched_footprint` against the warehouse: RF9's (none yet).

## What RF2 can rely on

- `src.researched_footprint` exists after the next full refresh, primary key `row_id`, index on
  `record_id`, no held row, every point with `lon_num`/`lat_num` inside the box, km marks castable
  with `::numeric`, `class` and `list_name` in their closed lists.
- **`source_host`, not `source_url`**: `etl.rf_tie_kind` takes the host. Empty host = a warehouse
  reference or words (624 rows); note that a reader's "e-GP tender … (…)" without an address then
  reads as `notice_copy`, not `record_page`. eprocure.gov.bd is the host of 1,141 of the 2,382 rows
  measured before the export.
- A step that reads the copy must skip itself while `src.researched_footprint` does not exist (until
  the first refresh after merge), as `37_lgcrrp.sql` does.
- A row with a new batch name, class or list from the sources lane is left out (counted) until this
  load's lists are widened (a one-line card); only a hard refusal stops the nightly copy.

## For RF9 (nightly checks)

A check "researched footprints left out at the load": read the counts from the comment of
`src.researched_footprint` (the JSON after "Left out at the load: "), print the total and the count
by check, and fail when `left_out` is above a bound (suggested: more than 0 is reported, more than 2%
of `rows` or more than 50 rows fails; the load itself refuses above 20%). Also fail when the comment
holds no such JSON (the load changed), and compare `rows` with the warehouse's count not held (rows
reloaded after the copy allowed, as the R1 copy checks do).

**That count must land before RF2's drawings rely on the copy.** An empty or header-only export file
loads 0 rows silently: "exported = loaded" holds (0 = 0), nothing is left out, the 20% bound does not
trip, and every researched drawing would vanish at the next build without a failing check. Only a
count against the warehouse catches it.

## R2's step table

None: the copy is not a build step. R2's step table (`etl/build/steps.ts` on `r2-refresh-from-step`, not on `main`) lists build steps only; a `from` rebuild reads `src` as the last copy left it.
