## Handoff: fixes for the independent data check. All 13 findings are handled, `pub` is rebuilt and swapped in, and `pnpm test:data` passes 39 of 39.

### Where I departed from the contract
Every item below is written into `docs/DATA.md` "Build as built"; nothing is left undocumented.
1. **Two new `pub` tables.**
   - `record_place`: each record's own places, before records are merged into works.
   - `build_info`: `built_at`, `rules_md5`, `src_loaded_at`.
   - `swap.sh` now refuses to swap if either is missing.
2. **A terminated contract is now `cancelled`.** A signed contract whose latest tender says "Contract Terminated" and that is not completed is `cancelled`, with `stage_at` NULL (231 works).
3. **The overdue due date can move later.** Due is the later of the planned completion and the eCMS end (a later eCMS end is an extension).
4. **Bangla headlines fall back to a larger place.** When `place.name_bn` is Latin, the Bangla headline names the nearest larger place that has a Bangla name. Char Fasson upazila gets চরফ্যাশন, set in `etl/places/build_place.sql` because no source has it.
5. **Portal lines that are not works are dropped** in step 10. They stay in `src`.
6. **A tender with no plan and no award can now get an office** from other tenders of the same organisation that share its official address or procuring-entity code. These carry `detail.office_name_from`.

### Result per finding
1. **Contracts not linked to their plan (major): fixed.**
   - `10_links.sql` has a second contract → plan rule: same organisation instead of office name, same package number, same year window, exactly one package, and title trigram similarity ≥ 0.5.
   - Checked against existing links: it agrees with the tender route on 156,181 of 156,236 (99.965%) and with the office rule on 509,357 of 509,363.
   - It links 86,395 more contracts. Works went from 1,375,823 to 1,288,608, and `planned` from 436,232 to 349,186.
   - All 12 example pairs are now one work.
   - New check: "contract-only works with one obvious plan-only twin". It counted 84,571 on the old `pub` and 0 now; it fails above 1%.
   - Not done: a tie-break when several packages fit was right only 98.4% of the time on the tender route, so 2,504 such contracts stay unlinked.
2. **Overdue resting on stale eCMS "Ongoing" (major): fixed.**
   - New rule `etl.status_unfinished_current`: an "Ongoing" counts only while its own eCMS end is less than 365 days old. The same clock applies to the portal's বাস্তবায়নাধীন and its end date.
   - Overdue went from 21,703 to 5,604 works; every one has an eCMS end within the last 12 months. Both example works are no longer overdue.
   - "Under way, completion not published, past planned completion" is now 707,423 works.
   - Checks added: no overdue work on a stale or missing status; every overdue work is under way, has a published status and is past due; no terminated contract is under way.
3. **National ID numbers in addresses (major): fixed.**
   - `etl.mask_nid` and `etl.mask_nid_jsonb` replace the number after an NID-style label (English or Bangla) with "[number removed]". This applies to record text, `detail`, firm names and addresses, and the hourly path.
   - 10 records and 2 firms were masked; phone numbers are kept.
   - Bare long numbers are not masked: every one I checked was a budget code or contract number.
   - New value scan in `pnpm test:data`, written independently of the masking function: 0 found.
   - `src` still holds the raw text; it is never shown.
4. **Dhaka works on thanas that are no longer current (major): fixed.**
   - `bld.place_cur` maps a non-current place to its successor in `record_place`, in the place-tree lookup, in the statistics' ancestors and in the sibling ranks.
   - Now 0 `work_place` rows sit on a non-current place. Dhaka North has 8,949 rows and Dhaka South 5,797.
   - The Banani example's headline now reads "ঢাকা উত্তর সিটি কর্পোরেশনে …".
   - 38 records on converted unions are now P4 (evidence `union_converted_to_pourashava`).
   - A sharpening rule that could put a work back on a Dhaka thana is fixed too.
   - New check: no rows on non-current places.
5. **Weak checks in `pnpm test:data` (minor): fixed.** It went from 18 to 39 checks.
   - Placement is now compared on each record's own places, with only the documented demotions allowed below the warehouse.
   - New: value scan for NIDs, an empty-title fix, the open-tender stage recomputed from the records, orphan checks, linking quality.
   - New: the sum over all contracts against the contract list (Tk 7,734.21 bn vs 7,734.27 bn, within 0.5%), plus 30 contract-list values field by field.
   - The sample now also covers portal works and ADP projects.
6. **Cancelled works dated on the back-fill day (minor): fixed.**
   - `etl.cancelled_on` gives no date when the cancellation was first seen on the warehouse's back-fill day, or more than 30 days after closing.
   - 5,266 of 5,524 cancelled works now have `stage_at` NULL and sort by their closing day (e.g. T-14184 sorts as 2014-12-08).
   - New check: no cancelled work is dated on the back-fill day.
7. **Road lines far from the named upazila (minor): fixed.**
   - A road line more than about 2 km (0.02°) from the named upazila is not drawn; the record stays P4 (1,681 record rows).
   - The 29 km Kaliakoir line is no longer drawn; that work keeps another road that does lie in Kaliakoir.
   - New check: no road line drawn far from its place.
8. **Sharpening accuracy (minor): fixed for the wrong cases; partial matches remain.**
   - A text naming two or more districts gives districts only. "Sundarban" is now a stop word. A single-digit "N 6" marks a road text.
   - Both wrong examples are fixed.
   - I read 40 new random sharpened rows: 39 right, 1 partial ("Basail Sakhipur" gave Sakhipur only), none wrong.
9. **Work types and Latin in Bangla headlines (minor): fixed.**
   - All 7 wrong types are fixed and each is now a case in `test_rules.sql`.
   - Tuned set: 91.7% (was 90.3%). Held-out set: 83% (was 81%).
   - Bangla headlines containing Latin letters: 0, with a check.
10. **Portal lines that are not works (minor): fixed.** Removed: 492 lines that are only a number or amount, 80 in SutonnyMJ encoding, 99 that are only a place name, and 122 English titles that name no object. 36,189 lines remain. A check covers the number and SutonnyMJ cases.
11. **Tender-only works with no office (minor): partly fixed.** 1,347 tenders get an office from the address or code lookup. 903 tender works still have none (no plan, no award, no matching tender); the check allows at most 1,000.
12. **Slow queries (minor): unplaced feed fixed; low-zoom tiles not my part.**
    - The unplaced feed needs `order by stage_at desc nulls last` to use its index. That is now documented and added to `queries.sql` as query 8: 0.2 ms.
    - z8-size boxes (117 ms) need counts per place or pre-built tiles. That belongs to the map work; I only documented it.
13. **Re-run hazards (minor): fixed; one fix not exercised.**
    - `swap.sh` now reports a failure to drop `pub_old` truthfully: the swap has happened.
    - The hourly update no longer reloads the rules. It runs only while `etl.rules_md5()` equals `pub.build_info.rules_md5`. Tested: with a probe function added it exits 1.
    - `build.sh`, `swap.sh` and `tenders.sh` take the refresh lock when run by hand. Tested: `tenders.sh` exits 0 when the lock is held.
    - The copy stage now kills background loads when it dies. **This was not exercised.**
    - `refresh.sh status` warns when `src` is newer than `pub`.

### State now (9 Dec, after a rebuild, the swap at 07:47 Dhaka and one hourly run)
| `pub` table | rows |
|---|---|
| `record` | 2,288,001 |
| `record_place` | 2,466,724 |
| `work` | 1,288,608 |
| `work_place` | 1,339,165 |
| `firm` | 80,880 |
| `office` | 15,994 |
| `place_stat` | 246,796 |
| `place_summary` | 5,525 |
| `indicator` | 231,158 |
| `build_info` | 1 |

- **Stages:** under_way 755,459 (overdue 5,604), planned 349,186, completed 157,684, tender_closed 16,169, cancelled 5,524, tender_open 4,586.
- **Indicators:** single_bidder 126,523, far_from_estimate 73,868, dominant_firm 25,163, overdue 5,604.
- **Work placement, all time:** P1 2.4%, P2 4.4%, P3 4.8%, P4 43.2%, P5 24.4%, P6 20.8%.
- **Hourly run:** 50 tenders changed, 6 new works.
- **Query times:** all under 4 ms, except fuzzy firm search at 104 ms.

### How to run
```
set -a; . ~/services/deshmap/deshmap.env; set +a
etl/build/build.sh                  # full build into pub_next (about 18 min)
etl/build/build.sh --from 35        # development
etl/check/run.sh pub_next           # checks, 110 s
etl/build/swap.sh
etl/refresh.sh tenders
pnpm test:data
```

### Left or doubtful
- `--from` only works from step 35 onward, because steps 20 and earlier rebuild `record`. I made step 90 rerunnable (`if not exists`).
- Step 20 now takes 197 s instead of 129 s (masking and the office lookup).
- 67 unions and some pourashavas still have Latin Bangla names in `place`; only the headlines work around them.
- In the first `pnpm test:data` run on `pub`, the random sample showed 2 differences, which I did not see (the check passed, under 1%). The rerun showed 0.
- No DeshMap systemd timers are installed yet.

### Files changed (nothing committed)
- `/home/deshloop/work/deshmap/etl/build/`: `00_rules.sql`, `test_rules.sql`, `10_links.sql`, `20_record.sql`, `30_place.sql`, `35_sharpen.sql`, `40_work_place.sql`, `50_work.sql`, `60_firm_office.sql`, `70_stats.sql`, `80_indicator.sql`, `90_search_index.sql`, `tenders.sql`, `tenders.sh`, `build.sh`, `swap.sh`
- `/home/deshloop/work/deshmap/etl/check/reconcile.ts`, `/home/deshloop/work/deshmap/etl/check/queries.sql`
- `/home/deshloop/work/deshmap/etl/refresh.sh`
- `/home/deshloop/work/deshmap/etl/places/build_place.sql`
- `/home/deshloop/work/deshmap/docs/DATA.md`, `/home/deshloop/work/deshmap/docs/SOURCE.md` (SOURCE.md §1 "later stages" is now current)