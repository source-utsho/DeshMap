# 55 — Card K0: the nightly passes again ("tender works with no office")

Branch `k0-no-office`, from `main` 61e4d83. No migration, no pub swap, no build run, nothing written
to `pub`, `pub_next`, `src`, `app` or the warehouse; no deploy. Measurements read the live `pub`
and `src`; the new rule ran on temp copies of `pub.record` and the rule tests ran against a
scratch copy of the rules in schema `etl_k0` (dropped afterwards). Scratch: `~/records/deshmap-scratch/k0-no-office`.

## Why the nightly failed

`tender works with no office` = 1,022 on 22 Dec (bar ≤ 1,000); 1,083 on the live pub on 23 Dec
(the hourly update keeps adding tenders). Every one of them is a work with tenders only (no plan
package, no contract) whose tender names no office:

| published | tender works | no office | share |
|---|---|---|---|
| 2026-12 | 7,329 | 537 | 7.3% |
| 2026-11 | 10,846 | 183 | 1.7% |
| 2026-10 | 8,394 | 107 | 1.3% |
| 2026-09 | 7,814 | 30 | 0.4% |
| older than 90 days (or no date) | 179,916 | 243 | 0.14% |

Cause: the e-GP notice prints no office name (neither `egp_tender_detail` nor
`egp_tender_notice_extra` has one; the warehouse does not have it either). The office comes from
the tender's plan package or award, and the warehouse collects the annual plan (APP) of a new
tender weeks later: only 35 of the 1,083 tenders' app_ids were in `egp_app_plan_line`. The count
grows with every new month of tenders and shrinks as plans arrive, so a count bar fails on growth.
Not the cause: office ids not copied (all 1,083 tenders have no office name at all), the
procuring-entity name missing from `pub.office` (there is no name to look up).

## What changed

- **`etl.fill_tender_office(tbl, only_ids)`** (00_rules.sql) replaces the two copies of the
  address/code fallback (20_record.sql nightly, tenders.sql hourly). Keys, in order, each used only
  when the named peers name exactly one office (leave-one-out accuracy on the live pub):
  `same_annual_plan` (app_id; peers are named tenders and plan packages, 198,839/198,841),
  `same_official_address` (180,746/180,825), `same_procuring_entity_code`,
  `same_address_and_designation` (192,771/192,819), `same_designation_and_place` (org + post +
  city + thana, 145,282/145,414). Never a district alone; names the rule gave are never peers.
  About 6 s per run (nightly and hourly).
- **tenders.sh** exits 1 with the existing "rules not the ones pub was built with" message while
  `etl.fill_tender_office` is missing, i.e. between the deploy and the first nightly build after it.
- **Check** (`etl/check/no-office.ts`, reconcile.ts): a share - all tender works ≤ 0.75% AND works
  published more than 90 days ago ≤ 0.25%. Losing the fill rule (1.3%) or the office join fails it.
- `test_rules.sql`: 12 office cases on 19 fixture rows (each key, the filter, given names not passed on, other organisation, contract rows, district only); `no-office.test.ts`: 9 cases. DATA.md "Tender
  office" and "Checks" updated.

## Result (rule run on a copy of the live pub's tenders, 23 Dec)

1,828 tenders given an office (940 address, 711 annual plan, 62 + 62 the two new post keys, 53
code); **874 tender works without an office (0.42%)**, down from 1,083; older than 90 days 174
(0.10%). Spot check of 12 new names: all the office the address and post say. The check on the
live pub (old rules): 1,083 = 0.52%, 0.14% old: passes.

## Tests

`test_rules.sql` all pass on the scratch schema; `pnpm vitest run
etl/check/no-office.test.ts etl/check/psql-rows.test.ts` 14 pass; `pnpm typecheck` ok; eslint on
the touched TS clean; `reconcile.ts --schema pub --only linking` 6 pass.

## Open

- **The e-GP tender listing names the office.** `public.egp_tender_observation.procuring_entity`
  (46k rows, Aug 2026 on) holds the office name when it differs from the organisation (15,148 of
  15,812 such tenders agree with the office we have; most of the rest are renamed offices). It
  would name 213 of the 874 left. It needs a new copy object (export, load, hourly, its count
  check), so it is a card of its own.
- Not run: a full `pub_next` build with the new step (the 07:10 nightly holds the lock). The
  orchestrator's next nightly after the deploy is the first real run; expect about 870-900 works
  without an office and the check at about 0.42%.
- Hourly runs between deploy and that nightly exit 1 (by design, above): deploy, then run the full
  refresh.
