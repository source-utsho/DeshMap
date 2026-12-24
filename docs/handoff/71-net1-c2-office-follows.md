# 71 — Network step 1, card C2: office follows

Check A19 (docs/specs/network-1-pages-feed/SPEC.md): an office can be followed, and the Following
page lists it with its new tenders and newly signed contracts. Branch `net1-c2-office-follows`.
Migration 160 is applied to `deshmap_test` only; nothing is deployed, and live `deshmap` is untouched.

## What changed

- `db/migrations/160_follow_office.sql`: `app.follow`'s `follow_kind_check` now allows `office`.
  `watch_target`, `follow_event` and `push_log` keep their three kinds, because push for offices is
  out of this step.
- `src/lib/follow/types.ts`: `office` is in `FOLLOW_KINDS`, and an office id is read like a firm id
  (`parseNumericId`: Bangla digits are read, and leading zeros, `0` and more than 16 digits are
  refused). The shared zod schemas use `FOLLOW_KINDS`, so the device store, `/api/follow`,
  `/api/follow/updates` and `/api/push` all accept `office` with no other change.
- `src/lib/follow/watch.ts` `recentOfficeNewsOf`: an office's tenders published in the last 180 days
  (not cancelled) and the contracts signed in the same window. Both come from `pub.work` through
  `work_office`. They are counted by Dhaka day, never after today, newest first, and at most 300.
  The item ids are `tender:<work_id>` and `signed:<work_id>`. `pub.work` holds no record id for these
  events, and a work has at most one of each, so the ids are unique. The query takes 13–55 ms
  (EXPLAIN ANALYZE, read-only, on the busiest offices).
- `src/lib/follow/updates.ts`: there is an office branch, and `officesNow` reads `pub.office`. The
  answer has `office {officeId, name, nWorks}`, `ids`, `newIds`, `newTenders`, `newContracts` and up
  to 5 `news` cards. An unknown office gives `found:false`.
- `src/lib/follow/api.ts` and `view.ts`, which were not in the touch list: they hold the answer
  type and the /following display item. Both were needed so /following can show an office. Its
  `seen` ids are remembered the same way as for places and firms.
- The /following page has an Offices group (অফিস / Offices) and `FollowedOffice`. It shows the
  office's heading, which links to `/office/<id>`, and "মোট কাজ: {n}টি". It then shows the new
  tenders and contracts line, the news cards, and "অফিসের সব কাজ দেখুন". The new bn/en keys are
  `section.office`, `news.both`, `office.works` and `office.see`.
- Alerts:
  - `worker/jobs/alerts.ts` keeps only `ALERT_KINDS = place, work, firm`. The SQL filters by kind,
    `alertTargets` drops other kinds, and `digestTarget` gives null for an office.
  - `buildDigest` (`src/lib/push/digest.ts`) gives null for an office.
  - A device that follows an office therefore gets no push for it. Its other follows still work.
- No screen offers an office Follow button. C4 adds it to the office page, and the e2e checks that
  the button is not there.

## Tests (written first; seen failing, then passing)

- Unit tests: `src/lib/follow/types.test.ts` (new) and `worker/jobs/alerts.test.ts` (new). These were
  red first (7 failed). `src/lib/follow/view.test.ts` gains an office case; that one was written
  after the code. `pnpm vitest run` on the three files plus `src/lib/push/push.test.ts` gives
  4 files and 23 tests passed.
- Integration tests:
  - `src/lib/follow/store.int.test.ts` gains an office op: it is stored, then removed, and
    `kind='person'` is still refused.
  - `src/lib/follow/updates.int.test.ts` (new) is the office branch. It picks the office with the
    most events in the window from the live `pub`, which today hits the 300 cap. It checks every id
    against `pub.work`: the office matches, the date is in the window, nothing is after today,
    nothing is cancelled, and the ids are newest first. It also checks seen/new and an unknown
    office.
  - Red first (4 failed), then 2 files and 11 tests passed.
- `e2e/net1-following.spec.ts` (new) gives 2 passed (phone and desktop). It also failed against
  the old components. It needs no `E2E_NET1` setting.
- `pnpm typecheck` is clean, and eslint on the changed files is clean.

## For the next session

- **Running e2e beside the settings file:** `DESHMAP_ORIGIN` in `deshmap.env` is the public site,
  so a dev server started with it refuses the spec's POST to `/api/follow/updates` with 403
  (`requireSameOrigin`). I ran the spec with `DESHMAP_ORIGIN=http://127.0.0.1:3242` exported after
  loading the settings. `e2e/follow-journey.spec.ts` has the same need. C1 may want to set this in
  `playwright.config.ts` webServer `env`.
- The test database: the int set-up (`src/test/int-setup.ts`, `scripts/migrate.ts` against
  `deshmap_test` only) applied 160. It also applied 305–308, which were pending there; live already
  had them. The store test uses the invented id `900000000000001`, and its own `afterAll` removes
  its rows. No office rows are left behind.
- The plan said "largest office", but the offices with the most works overall have nothing in the
  last 180 days. The int test therefore picks the busiest office inside the window instead.
- Not done: no int run of `worker/jobs/alerts.int.test.ts` (heavy, while another job runs), and no
  live alerts run with an office follow. The skip is covered by unit tests of `alertTargets`,
  `digestTarget` and `buildDigest`, and by the kind filter in the `followers()` SQL.
