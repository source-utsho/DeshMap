# 82 — Card R4: the slow checks, rewritten with the same answers

Branch `r4-typed-upazila-check` from `origin/main` at `7f8311d` (R1 merged). Only
`etl/check/reconcile.ts` changed, plus the docs. Nothing deployed, no migration. Live `pub` and `bld`
were only read, with read-only queries; no scratch objects.

## What changed

Every check keeps its line, its threshold and its sample output; only the queries changed.

- **"typed-coordinate pins more than 2 km outside the upazila their text names"** (2,138 s of the
  2,186 s run). The planner estimated namedUnionCte's `upz` at one row, so for each `upz` row it
  re-read the materialised `p` (all 65,713 P1 pins, every regex). The check now selects the 2,385
  typed pins first and reads the upazilas from their records' texts only. The text is the
  record's, so a record's upazilas are the same whichever of its pins they are read from.
- **"pins more than 2 km from every union their text names, spelled within a letter"** (339 s).
  `m` compared each of 44,064 names with every union of 4,606, filtering by district afterwards:
  3.8 million name-union pairs. For each pair, with each union's three aliases, it recomputed
  `dm_skel` and the core regex of the alias. Now each alias's skeleton and core, and each name's
  skeleton, are worked out once. The district match is an equality join on the pin's district and,
  when it differs, the office's. Each union still comes once, as `u.district_id in (…)` gave it.
- **"agent site items: written by step 36 and kept by step 50 for current works"** (222 s). The
  expected count counted each record's parts with a subquery per payload row over the unindexed
  `bld.m3_item_payload`, about 39,000 by 39,000. It is now one window count. A null `record_id`
  has 0 parts, as the subquery's `=` gave it.
- `START_FIRST` is reordered for what is now longest.

## Proof (25 Dec 2026, same pub: built 24 Dec 21:29 UTC, `pub` row counters unchanged)

Each proof compares the old and the new query as full row lists, both ways, with `except all`. For
the second and third check, one statement holds both queries, so they read one snapshot.

- **Typed upazila.**
  - The old query, run once as the check runs it but listing its rows, took 2,277 s (07:53–08:31).
    The new one, generated from this branch's code, took 4.7 s.
  - Both lists are empty, the check's 0, and identical (`diff`).
  - An empty list proves little, so the parts were compared too, in one statement. Every one of the
    2,242 records with a typed pin gets the same upazilas both ways: 1,708 records have upazilas,
    none differing either way. The candidate rows before the last three filters are 1,344 both
    ways, none differing either way. 8 of them are more than 2 km away, and the union-word filter
    leaves 0.
  - `pub`'s write counter and row counts were the same at 07:53 and at 08:31.
- Loose union spelling: the old list (9 rows: C-122646 five times, C-173428, C-2699788, C-607748,
  C-661234) equals the new list. The new query took 7.7 s on its own, while the nightly ran.
- **Agent site items.**
  - Read on the `bld.m3_item_payload` that the running nightly's step 36 had just made: 39,442 rows,
    none with a null `record_id`.
  - Old and new give the same 26,004 (qid, record_id, part) rows, none differing either way, in one
    snapshot.
  - The new count took 4.1 s on its own; the old one, by the proof's time, about 260 s.

## Looked at, left as they were

- **"R1 awards of their own that another R1 record publishes as the same award"** (221 s). The
  planner estimated `x` at one row, so `x` by `y` runs as nested loops, testing `similarity()` on
  each pair. Each surviving pair also cross-joins two seq scans of `src.bppa_contract_award` on
  `'B-' || record_id`. A rewrite (hash joins on the equality keys, the supplier names joined once)
  is possible. But there are nine rules of pairwise conditions, each needing its own proof, so it
  is not done here: it is the next one.
- **"works placed outside their office's district only by a road or project name"** (165 s). The
  cost is `etl.strip_road_names` and `dm_norm` on 82,909 long texts, which the check needs.
  Normalising each text once was rewritten and proved equal: 17 = 17 works, none differing either
  way. But it was only 210 s down to 157 s under load, so it was put back. The remaining time is
  the functions themselves.

## Expected check run

Measured parts of the 25 Dec run (seconds, six at a time), with the rewritten checks at their new
times:
- every check together: about 3,683 s before, about 1,000 s after;
- the longest single part is `otherSources`, 332 s.

So a full run should take about 6–7 minutes, bound by `otherSources`, against 2,186 s. This is an
estimate, not yet measured: a full run waits for the lock after the nightly and R2.
