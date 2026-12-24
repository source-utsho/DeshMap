# 77 — Card K11c: method 7 import faults

Branch `k11c-import-faults` from `origin/main` at `5ccda7d`. The three faults the K11b dry run (25 Dec
2026) found in `pnpm loc:import`'s checks, plus a guard that LGED survey points never become a pin.
Prompt version, prompt text, payload, `etl.loc_hash_*` and `36_locate.sql` untouched: no answer goes
stale.

## What changed

- `src/lib/loc/validate.ts`
  - `pickable()` and `NAME_AID_SOURCES` (`lged_edu`). A pick of an `lged_edu` candidate is refused
    whether or not it is flagged: 354 of the 2,666 `lged_edu` candidates in the live queue carry no
    flag and were pickable before.
  - `names_differ` is refuted only by a candidate a reader could pick. Frees the items whose only
    same-name candidate is a flagged LGED point (C-183415, C-281185, C-140534, C-221049): 862 of
    26,001 live site items had no `names_differ` answer only because of such a candidate.
  - `namedAsOtherKind()`: a candidate whose own names carry a school, college or madrasa word and
    none of the phrase's kind supports `type_mismatch` and refutes `name_and_type_match` (C-103456:
    a girls' high school listed as a college, for a women's college). On `main` the only answer
    that loaded for C-103456 was a `name_and_type_match` pick of that school.
  - `sameNameRespelt()` / `latinSkeleton()` (Latin rules of `public.dm_skel`): `name_and_type_match`
    also holds when a name of the pick is the phrase's whole name respelt, still only above
    `PICK_NAME_FLOOR` and of the exact kind (C-351646, s_name 0.548 from a generic word spelt two ways).
- `etl/build/37_loc_agent.sql`: no `agent_site` row from `lged_edu`, nor from an OpenStreetMap point
  whose source tag says LGED (as 36 and 51 count it; 0 such candidates in the live queue today).
- Fixture: the pickable high school is now `nsdi:aa11` (was `lged_edu:aa11`); `loc.int.test.ts`
  follows the rename.

## Measured (read-only on live `pub.loc_candidate`, scratch copy of the seven items)

| item | answers that load on `main` | on this branch |
|---|---|---|
| C-103456 | pick of the school (`name_and_type_match`) | `none` / `type_mismatch` |
| C-140534, C-183415, C-221049 | nothing | `none` / `names_differ` |
| C-281185 | NSDI pick (`two_sources_agree`) | the same, and `none` / `names_differ` |
| C-313812 | NSDI pick (`name_and_type_match`) | unchanged (an unflagged same-name NSDI point is pickable; `ambiguous` also loads) |
| C-351646 | `none` / `names_differ` | the same, and the NSDI pick (`name_and_type_match`) |

## Not done

- `pnpm test:int` not run: it writes `app.loc_answer` in `deshmap_test`, which another session is using.
  `loc.int.test.ts` changed only by the fixture rename (typechecked).
- Step 37 not run (no build); the new condition was parsed by a read-only select on `gz.feature`.
- A reconcile check belongs in `etl/check/reconcile.ts` once its restructuring lands: no
  `bld.record_place` / `pub.record_place` row with `method = 'agent_site'` whose feature is from
  `lged_edu` or is an OpenStreetMap point with an LGED source tag.
