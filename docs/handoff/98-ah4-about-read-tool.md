# 98 · AH4: the "about here" read tool

Card AH4 of `docs/specs/about-here/PLAN.md` (the read of SPEC section 9). Branch `ah4-read-tool` from
`origin/main` 88bff10. Builder session, 25 Dec 2026.

## What was built

- **`pnpm loc:about`** (`scripts/loc-about-read.ts`; its rules in `src/lib/loc/about-read.ts`).
- **`docs/specs/about-here/READ-SHEET.md`**: the readers' sheet. The two questions and the right/wrong
  rule are word for word from the spec (a test compares them).
- **SPEC section 9**: the location session's ruling on works that name several institutions, added to
  the spec and the sheet on 25 Dec 2026, before any read was drawn. Data rule 10 draws such a work only
  when every named institution has its own accepted marker, so each item is one of a complete set and
  the words on the marker stay true. No bar and no counting rule changes; unsure still counts as wrong.
- Tests: `about-read.test.ts` (no database) and `about-read.int.test.ts` (makes and drops its own
  database `deshmap_test_ah4_<pid>`, with a mock `bld.about_would` in the PLAN's shape).

## How to run the read

```
pnpm loc:about sample --seed dm-about-read-1 --n 200 --floor 30 --exclude <file> --exclude <file>
pnpm loc:about score "$DESHMAP_EXPORT_DIR/loc/about/dm-about-read-1"             # verdict only
pnpm loc:about score "$DESHMAP_EXPORT_DIR/loc/about/dm-about-read-1" --record    # records it, moves the gate
```

**The exclude file.** One item a line, `record_id<TAB>part` (part 0 for a work with one institution).
Lines starting with `#` are ignored. A header, a blank line, Windows line ends, a missing part, an
unreadable file or a file with no item stops the run. At least one `--exclude` is required. **The lists
must hold the identity audit, the Overture read and the back-test items:** the tool reads only
`app.loc_audit` and its own earlier samples by itself.

**What is left out:** the listed items; every part of a record in `app.loc_audit` (its rows name no
part); the items of earlier samples. An item read through another record of the same work counts as the
same item. The tool prints how many markers each source removed, and for each file how many lines
matched an item of `pub.loc_candidate` (record and part). Lines that match none are listed in
`about-keys/<seed>.unmatched.tsv`; a file with no match at all stops the run.

**The files,** under `$DESHMAP_EXPORT_DIR/loc/`:

| File | For |
|---|---|
| `about/<seed>/a/<seed>-a.jsonl`, `about/<seed>/b/<seed>-b.jsonl` | one reader each: give a reader only its own folder and the sheet |
| `about/<seed>/a/<seed>-a.answers.jsonl` (and `b`) | where that reader writes its answers |
| `about-keys/<seed>.key.json` | item to work, record, part, feature, list and the two readers' ids; never for a reader |
| `about-keys/<seed>.answers.json` | sha256 of both answer files, written at the first score |

**The seeds.** `dm-about-read-1`, then `dm-about-read-2` only when a **failing** eval of
`agent_site_about` on seed 1 is in `app.loc_gate_eval` (the note and the detail carry the seed). That
holds for drawing and for recording seed 2; if seed 1 passed, seed 2 is refused. A recorded seed is never
drawn or recorded again, whatever folder is used. Live, no other seed runs, and only 200 items with a
floor of 30; other values need `--test-db`.

**What `sample` also refuses:** a list of the gate's `lists` with fewer fresh items than the floor
(named, with its count) or than its share; a list in the build that the gate does not name; a marker
with no matching item in `pub.loc_candidate` (two builds).

**What `score` does:** run it only when both readers are done. The two files have different item ids, so
an answer file belongs to one reader: the other reader's file, or one file given twice, is refused (equal
verdicts are not). A malformed line goes back to its reader. A file with answers
missing is refused; `--allow-missing` scores it dry (missing = wrong) and fixes no hash; it is never recorded. **The first score fixes the answers:** changed files are refused after it,
with or without `--record`. The bar is judged only by `etl/build/loc_gate_eval.sh`, with
`LOC_GATE_ROLLBACK=1` unless `--record`. The recorded detail has the strata, the seed and both sha256.

## Choices to know

- Drawing order: md5 of `<seed>:<work_id>:<part>:<feature_id>`. Shares follow all would-draw markers of
  each list, before exclusions, with the floor for small lists.
- An item that cannot be shown without a coordinate-like number gives way to the next of its list, and
  the count is printed.
- The buying office is not shown: SPEC section 9 does not list it, though `renderItem` has it.
- PLAN section 3 gives `work_id` as text; `pub.work.work_id` is a bigint. The tool reads either.

- A work with two institutions is two items, and the sample may hold both.

## Known limits

- Until a read is recorded, only the files in `$DESHMAP_EXPORT_DIR/loc` remember it: another export
  folder, or deleting `about-keys/`, would allow a new draw or a new first score. `sample` and an
  unrecorded `score` write nothing to the database by design. Once recorded, the database decides.

## Not done

- Not run on the live database: `bld.about_would` and migration 312 are not there yet.
- `pnpm loc:about` is not in ARCHITECTURE's list of scripts (docs are AH9's).
