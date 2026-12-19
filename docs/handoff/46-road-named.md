# 46 — Card 1a: "the title names this road", a data-only link (method 9)

Branch `road-named-links` from main (3d70d93). Nothing visible changes, no line is drawn, no gate is
opened, nothing was written to the live `deshmap` database, no swap, no deploy. Card 1b (the camera
listing) reads the table this card builds.

## What was built

- **Rules** in `etl/build/00_rules.sql` (cases in `test_rules.sql`): `etl.road_ends` (a road's name →
  its ends), `etl.road_end_rare` (in at most 3% of the upazila's titles, at least 1),
  `etl.road_title_key` (a title run together), `etl.road_ends_in` (distinct ends found; an end inside
  another found end counts once), `etl.road_ends_one_item` (the ends found in one item of a title of
  several, with the item split of `road_item_text`). The generic-word regex, the end separators and the
  three item regexes are now constant functions (`road_generic_re`, `road_end_sep_re`,
  `title_item_split_re`, `title_item_mark_re`, `title_item_first_re`) shared with `road_name_agrees`
  and `road_item_text`, so the new rule cannot drift from them. **Their outputs are unchanged**: old and
  new compared on 113,591 pairs (every road line pair, every new link, 20,000 random road works against
  a road of their upazila): 0 differ. `test_rules.sql`: 16 stage cases, 609 other cases, all pass.
- **Step 52** `etl/build/52_work_road.sql` → `pub_next.work_road` (record_id, work_id, road_code,
  ends, n_roads, basis `named` | `mapped`; PK record_id + road_code; indexes on road_code, work_id).
  It prints the pair counts and the links by basis and by work type.
- `etl/build/swap.sh` requires `work_road`; `etl/check/reconcile.ts` checks every link's work, record
  (of that work) and road exist, the basis is known and a `named` link has ≥ 2 ends.
- **Migration** `db/migrations/302_road_named_gate.sql`: the gate `road_named` (method_no 9; the check
  widened to 0-9), threshold `{"test":"hand_read_50","precision":0.9,"n_min":50}`, **closed**. Tried in
  `deshmap_test` inside a rolled-back transaction. Why 302 and not 350: 300-349 is the location range
  (docs/ARCHITECTURE.md) and this is a location gate; 349 is taken as "the top of the range" but 302 is
  free, and migrate.ts applies by name once each, so a lower number after 349 is fine.
- Docs: LOCATE.md (method row 9, yield row, gate bar, "Method 9" section), DATA.md (`pub.work_road`).

## Numbers (scratch database `deshmap_c1a`, a copy of live pub, 20 Dec 2026)

Step 52 takes **124 s** (titles run together, 699,755 works: 71 s, almost all `dm_norm`; road ends
100,367 rows: 4 s; title hits 775,991: 23 s; candidates and insert: the rest).
Candidate pairs 36,746 → 36,256 (an end inside another counted once) → 35,126 (one-item test).
`work_road` 40,225 rows: **named 30,866** links, 26,540 works, 11,674 roads, 22,616 works with one road;
**mapped 9,359** links, 8,846 works (4,260 also found by name; 5,099 not). Named by type (links / works /
works with no pin or line): road 27,937 / 24,140 / 23,364; bridge_culvert 2,773 / 2,268 / 2,079;
repair_maintenance 156 / 132 / 132.

**Hand read**: 50 named links, `n_roads = 1`, order `md5('dm-c1a-road-named:' || record_id || road_code)`:
47 right, 1 wrong (a community-clinic repair whose title names a union and a hat that are a road's
ends), 2 unclear counted as no (a road with the same two ends by another place) = **94%** (Wilson lower
bound ~84%). No tightening needed. 10 works with `n_roads > 1`: 3 name two roads rightly; 5 are one
right road plus siblings sharing two of its ends (the most ends wins in 2 of 4); 2 wrong (a
house-to-house title, a long numbered list). **Card 1b should list `n_roads = 1` links, or for
`n_roads > 1` only the link with the most ends when it is unique.** Judgements are in the builder's
scratch, not committed (titles may hold names).

## After deploy (orchestrator)

1. Deploy applies migration 302 (`pnpm db:migrate`): the gate exists, closed.
2. The next nightly run (`deshmap-refresh.timer`, 07:10, `etl/refresh.sh`) builds step 52, checks and
   swaps; it also installs the new rules and their hash, so the hourly update keeps working. **Do not
   run `build.sh --only 52` on live by hand**: it loads the new rules into `etl` without a swap and the
   hourly update then refuses to run until a good nightly.
3. Check: `select basis, count(*) from pub.work_road group by 1;` (expect about 31k named, 9k mapped).
4. Gate measurement, only if Card 1b wants the gate: draw 50 on live pub (`basis = 'named' and
   n_roads = 1 order by md5('dm-c1a-road-named:' || record_id || road_code) limit 50`, with the title
   and road name), read them by hand, then
   `etl/build/loc_gate_eval.sh road_named hand_read_50 50 <n_hit> "50 named links, n_roads=1, seed dm-c1a-road-named:, read by hand; unclear counted as no" '{"seed":"dm-c1a-road-named:"}'`.
   **A passing result (≥ 45 of 50) OPENS the gate** — loc_gate_eval.sh enables it on a pass. Nothing
   reads the gate yet; 1b decides whether it should.

## Open questions and worries

- `road_name_agrees`' generic list misses words `dm_norm` never produces (`school` is `schul`,
  `office` `ofice`, `mosque` `moskue`, `primary` `primari`, `govt` `gobt`, `uzr` `ujr`, `upazila`
  `upajila`, `river` `riber`, `uttar` `utar`, `culvert` `culbert`, `highway` `highwai`). The new rule
  adds them for itself only; fixing the shared list changes today's drawn lines and needs its own
  measurement.
- `work_road` is nightly only: works the hourly update adds have no named link until the next build,
  and their anchor may move to a newer tender (`record_id` is the anchor at build time; inside pub join
  on `work_id`).
- Remaining misses are works naming a union and a hat that are also a road's ends, and sibling roads
  sharing two ends; a bracket splits one place into two ends ("Shahadebpur UP (Pouzan)").
- The scratch database `deshmap_c1a` is **kept** for the reviewer (pub_next copies, `work_road`, the
  `bld.wr_*` tables, `etl_old` with main's two functions). Drop with
  `X4_DB=deshmap_c1a scripts/x4-scratch-db.sh drop`.
