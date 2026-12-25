# 77 — Card K11c: method 7 import faults

Branch `k11c-import-faults` from `origin/main` at `5ccda7d`. The three faults the K11b dry run (25 Dec
2026) found in `pnpm loc:import`'s checks, plus a guard that LGED survey points never become a pin;
then one fix round from the independent review. Prompt version, prompt text, payload, `etl.loc_hash_*`
and `36_locate.sql` untouched: no answer goes stale.

## What changed

- `src/lib/loc/validate.ts`
  - `pickable()` and `NAME_AID_SOURCES` (`lged_edu`). A pick of an `lged_edu` candidate is refused
    whether or not it is flagged: 354 of the 2,666 `lged_edu` candidates in the live queue carry no
    flag and were pickable before.
  - `names_differ` is refuted only by a candidate a reader could pick. Frees the items whose only
    same-name candidate is a flagged LGED point (C-183415, C-281185, C-140534, C-221049): 862 of
    26,001 live site items had no `names_differ` answer only because of such a candidate.
  - `namedAsOtherKind()`: a candidate whose own names carry a school, college or madrasa word (English
    or Bangla, স্কুল included, also glued to the word before: "Degreecollege", "উচ্চবিদ্যালয়") and
    none of the phrase's kind supports `type_mismatch`, and is never picked, whatever the reason
    (C-103456: a girls' high school listed as a college, for a women's college). On `main` the only
    answer that loaded for C-103456 was a `name_and_type_match` pick of that school.
  - `sameNameRespelt()` / `latinSkeleton()` (Latin rules of `public.dm_skel`): `name_and_type_match`
    also holds when a name of the pick is the phrase's whole name respelt, above `PICK_NAME_FLOOR`
    and of the exact kind (C-351646, s_name 0.548 from a generic word spelt two ways). The whole-name
    skeleton is **not** stricter than method 3's core skeleton by itself (its length guard never
    bites, kind words always give letters; digits drop out; kh folds into k). The review showed it
    loading other institutions ("Aral High School" 14 km away for "Aralia High School", C-744018;
    numbered and lettered siblings; a second point beside a perfect match, C-260033). It now also
    needs: a phrase core of three consonants or more; equal numbers (as numbers: "No-02" = "No. 2");
    equal words of three letters or fewer, unfolded ("(Ka)" is not "(Kha)"); no other candidate of
    the exact kind with `s_name ≥ 0.9`.
- `etl/build/37_loc_agent.sql`: no `agent_site` row from `lged_edu`, nor from an OpenStreetMap point
  whose `source` or `source_name` tag says LGED (the tags `etl.m3_point_list` reads; any "lged" in
  them, fail closed; 0 such candidates in the live queue today).
- `loc.int.test.ts`: the mock `gz.feature` has `ext_ids`; three more records agreed by two readers on
  an `lged_edu` point, an OSM point with `{"source": "LGED"}` and one with an LGED `source_name`
  must give no row. The pickable fixture school is now `nsdi:aa11` (was `lged_edu:aa11`).

## Measured (read-only on live `pub.loc_candidate`, scratch copies of the items)

| item | answers that load on `main` | on this branch |
|---|---|---|
| C-103456 | pick of the school (`name_and_type_match`) | `none` / `type_mismatch` |
| C-140534, C-183415, C-221049 | nothing | `none` / `names_differ` |
| C-281185 | NSDI pick (`two_sources_agree`) | the same, and `none` / `names_differ` |
| C-313812 | NSDI pick (`name_and_type_match`) | unchanged (an unflagged same-name NSDI point is pickable; `ambiguous` also loads) |
| C-351646 | `none` / `names_differ` | the same, and the NSDI pick (`name_and_type_match`) |
| C-744018, C-709366, C-585291 | the s=1.0 point only | the same (the "Aral" points stay refused) |
| C-260033 | the two s=1.0 points | the same (the respelt third point stays refused) |

Live queue (the reviewer's 5,080-item extract): picks that load only through the respelt path: 167
before the review fix (the reviewer's count), 125 after; none of them with a same-kind candidate scoring 0.9 or more.

## Not done

- `pnpm test:int` not run: it writes `app.loc_answer` in `deshmap_test`, which another session is
  using. The changed `loc.int.test.ts` is typechecked only.
- Step 37 not run (no build). Its insert was planned (`explain`, nothing run) in a read-only
  transaction against live `bld` / `pub` tables, and the new condition checked on values.
- A reconcile check belongs in `etl/check/reconcile.ts` once its restructuring lands: no
  `bld.record_place` / `pub.record_place` row with `method = 'agent_site'` whose feature is from
  `lged_edu` or is an OpenStreetMap point with an LGED `source` / `source_name` tag.

## Open (review remarks left alone)

- The 0.6 threshold of `name_and_type_match` is unchanged.
- `validate.ts` cannot see that an OSM candidate was copied from LGED (the payload has no tags); a
  pick of one is accepted there and dropped by step 37.
- `namedAsOtherKind` tells school from college from madrasa, not primary from high school ("Aralia
  Govt. Primary School" is also listed as "Aralia High School" in one NSDI point).
- `two_sources_agree` counts LGED's survey as the second source (C-281185): a name aid, as ruled,
  while the point is NSDI's.
