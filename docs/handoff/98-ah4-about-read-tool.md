# 98 · AH4: the "about here" read tool

Card AH4 of `docs/specs/about-here/PLAN.md` (the read of SPEC section 9). Branch `ah4-read-tool` from
`origin/main` 88bff10. Builder session, 25 Dec 2026.

## What was built

- **`pnpm loc:about`** (`scripts/loc-about-read.ts`; its rules in `src/lib/loc/about-read.ts`).
- **`docs/specs/about-here/READ-SHEET.md`**: the readers' sheet. The two questions and the right/wrong
  rule are word for word from the spec (a test compares them).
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
same item. The tool prints how many markers each source removed.

**The files,** under `$DESHMAP_EXPORT_DIR/loc/`:

| File | For |
|---|---|
| `about/<seed>/a/<seed>-a.jsonl`, `about/<seed>/b/<seed>-b.jsonl` | one reader each: give a reader only its own folder and the sheet |
| `about/<seed>/a/<seed>-a.answers.jsonl` (and `b`) | where that reader writes its answers |
| `about-keys/<seed>.key.json` | item id to work, record, part, feature and list; never for a reader |

**What `sample` refuses:** a list of the gate's `lists` with fewer fresh items than the floor (named,
with its count) or than its share; a list in the build that the gate does not name; an `n` or floor
under the gate's own; a seed already drawn; live, a seed that is not one of the two pre-registered, or
the second without the first; a marker with no matching item in `pub.loc_candidate` (two builds).

**What `score` does:** a malformed line stops it and goes back to the reader; a missing answer counts as
wrong, and how many were missing is printed. The bar is judged only by `etl/build/loc_gate_eval.sh`,
with `LOC_GATE_ROLLBACK=1` unless `--record`. `--record` is refused for a seed already recorded.

## Choices to know

- Drawing order: md5 of `<seed>:<work_id>:<part>:<feature_id>`. Shares follow all would-draw markers of
  each list, before exclusions, with the floor for small lists.
- An item that cannot be shown without a coordinate-like number gives way to the next of its list, and
  the count is printed.
- The buying office is not shown: SPEC section 9 does not list it, though `renderItem` has it.
- PLAN section 3 gives `work_id` as text; `pub.work.work_id` is a bigint. The tool reads either.

## For the location session to decide before the draw

A work naming several institutions gives one item per institution. Question 1 ("Is the institution the
work's title names this institution?") does not say what to answer then, and an "unsure" counts as
wrong. The sheet keeps the pre-registered words and adds nothing. If a sentence is wanted ("when the
title names several, answer for whether this is one of them"), add it to SPEC and sheet before drawing.

## Not done

- Not run on the live database: `bld.about_would` and migration 312 are not there yet.
- `pnpm loc:about` is not in ARCHITECTURE's list of scripts (docs are AH9's).
