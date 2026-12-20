# 51 — Card 3b: answers to open reports, and the daily queue alert

Branch `card-3b-report-answers`, stacked on card 3a (`card-3a-open-reports`, head f404ed0, itself
from `main` 0dc99bf): 3a was not on `origin/main` when this card finished, so the branch was not
rebased. Ship 3a first; this branch then merges on top of it (or rebase it onto `main` once 3a is
there). No gate opened, nothing written to the live `deshmap` database or the warehouse, no deploy.

**Migrations 145 and 151 are not applied to `deshmap`** (nor 144, card 3a). The ship step runs
`pnpm db:migrate` before the deploy: the route, the report page, the admin queue and the worker job
read `app.contribution.open_report_id` and `app.admin_push`.

## What was built

- **Answers** ("this is work X"): on an approved open report anyone can say which work the photos
  show.
  - Store: migration `145_report_answers.sql` adds the kind `answer` to `app.contribution`, with
    `open_report_id` (a foreign key inside `app`, cascading), a check tying it to the kind, the
    partial unique index `contribution_answer_once` (report, identity; pending or approved) and an
    index of a report's answers. `record_id` is the work it names.
  - Rules: `src/lib/contrib/answer.ts` (`groupAnswers`, `answerOffer`, `mergeChoices`,
    `toAnswerChoice`, `ANSWER_CHOICES_MAX`), unit-tested in `answer.test.ts`, which also checks
    migration 145 against `CONTRIBUTION_KINDS`.
  - API: `POST /api/contrib {kind: 'answer', openReportId, recordId}`. The record is checked like
    any other (`no_such_work`), the report must be listed (`no_such_report`, 404), and a second
    answer from the same device is refused (`report_answered`, 409, by the route and by the unique
    index).
  - Reads in `store.ts`: `answerableReport`, `ownAnswer`, `answersOfReport` and
    `reportsAnsweredFor`. Answers are kept out of `listForRecords`. In
    `src/lib/data/open-reports.ts`: `answerChoices` and `reportAnswers`.
  - Report page (`/open-report/[id]`): the section "এটি কোন কাজ?" shows each approved answer group
    (work link, place, precision badge, count). With two or more groups it also says that citizens
    name different works. Then come the note, the author's own waiting or published answer, and the
    chooser (`AnswerChooser.tsx`), which starts closed and offers the road's works, the area's
    works and search.
  - Work page (`CitizenMedia.tsx`): "Photos from open reports that a citizen says are of this
    work", showing each report's photos with the date and a link back.
  - `/me` and the work's own-pending card: the answer kind has an icon and a link to the report.
  - Admin queue (`QueueItemCard.tsx`, `review.ts` `ReviewFacts.answer`): shows the report (number
    as a link, photos, what they show, road, area), a warning when the report is no longer listed,
    the answers already approved with counts, and a note. Approve, reject and remove work as for
    every kind.
- **Daily queue alert** over the existing web push:
  - Migration `151_admin_push.sql` creates `app.admin_push`.
  - `POST /api/admin/push` (`requireAdmin`) takes the actions `status`, `on` and `off`.
  - `src/lib/push/admin.ts` saves and removes rows and does the send. `admin-alert.ts` decides when
    it is due and builds the message, and is unit-tested.
  - The worker job `queue-alert` is in `worker/jobs/index.ts`.
  - The switch (`AdminAlertSwitch.tsx`) sits under the `/admin` queue.
- Words: `contrib.answer.*`, `contrib.kind.answer`, `contrib.error.{no_such_report,report_answered}`,
  `admin.item.answer.*`, `admin.item.kind.answer`, `admin.alert.*`, in bn and en.
- Docs: SPEC §8 (Answers, Daily queue alert) and §9; DESIGN (answers, the alert switch, Words: "a
  citizen"); ARCHITECTURE (what can be sent, Answers, The daily queue alert, the worker, the
  migrations table).

## Decisions not in the brief

- **How answers are stored:** an answer is a contribution kind, not a table of its own. It gets
  moderation, the log, blocking, withdrawing, `/me` and the per-author limit for free.
- **One answer per device per report** while it waits or stands. A rejected or withdrawn answer
  frees the device to answer again. Someone with two devices (or a cleared cookie) can answer
  twice, which the moderator sees as a second answer.
- **Order of answer groups:** groups are shown in the order of their first approval and are never
  ranked by count. Every approved group is shown, so the page never picks a truth. Each group says
  how many named that work.
- **What the chooser lists:**
  - Works are grouped by work (`anchorRecordId`), and the works happening now come first
    (`FIND_IT_ORDER`).
  - Purchases and cancelled works are left out. A tender is listed only until its closing day.
  - At most 12 works per list (road, area).
  - Any precision is allowed, since this is a list and not a map. Search covers anything else.
  - Road works come from `pub.work_place.road_code`, plus the works naming the road while the gate
    `road_named` is open, as in the capture flow.
- **Wording:** "a citizen" / "নাগরিক", not "visitor", following 3a and DESIGN "Words" (now written
  there). The brief's "a visitor says this is <work>" is shown as "১ জন নাগরিক বলছেন, এটি এই কাজ:" /
  "A citizen says this is:".
- **The work page** shows the answered reports' photos in their own block, apart from the work's
  own citizen photos, with a link to the report. Answers never count as the work's own
  contributions.
- **The chooser starts closed** (one button). The approved answers come first.
- **Moderators' view of an answer:** they see the answers already approved for the same report, so
  they can tell agreement from a new claim. They are told when the report is no longer listed.
- **The alert has its own table:** `app.admin_push` and `/api/admin/push`, not rows in
  `app.push_subscription`. That table belongs to the anonymous follow list, which is keyed by
  device identity. Switching the alert off deletes only the server row and leaves the browser's
  subscription, because follow alerts may share it.
- **When the alert is sent:** from 09:00 Dhaka time, once per Dhaka day, only when something waits.
  An empty queue does not use up the day, so an item arriving at 15:00 is still announced that day.
  The check is one count query a minute until it sends. The notification has a TTL of 12 h and
  opens `/admin`.
- **What the alert counts:** pending contributions only. Correction requests (`/admin/corrections`)
  are not counted.
- **Failed sends:** a "gone" subscription deletes its row, and so does a tenth failure in a row (the
  same rule as follow alerts).

## What was measured

- Unit: `pnpm test` 116 files and 1,241 tests pass. The new tests are `answer.test.ts` and
  `admin-alert.test.ts`, and the i18n parity test covers the new keys.
- Integration (`deshmap_test`): `src/lib/contrib/answer.int.test.ts` (4 tests) and
  `src/lib/push/admin.int.test.ts` (2 tests) pass with `open-report.int.test.ts` and
  `store.int.test.ts` (18 tests in all).
  - The send test runs inside a transaction that is rolled back, with a fake push service: an empty
    queue sends nothing; then 1 sent, 1 gone (row deleted), 1 failed (failures 1).
- e2e, against the scratch database `deshmap_card3b` (created, localized, migrated, dropped
  afterwards; dev server on 3244):
  - `e2e/report-answer.spec.ts` passes on the phone at 360×740 in 27.5 s. It sends an open report,
    approves it, opens the chooser (12 area works for UN-848), searches, sends, checks the pending
    state and the 409, approves in `/admin` (report photos shown, alert switch rendered), then
    checks the report page and the work page.
  - No road works were listed for road 152703068 in the scratch copy, because `road_named` is
    closed there.
  - Screenshots are `e2e/screenshots/c3b-*.png`.
- Regressions: `e2e/open-report.spec.ts` and `e2e/admin-moderation.spec.ts` pass on the scratch
  database (5 passed, 1 desktop skip). `pnpm typecheck` and `pnpm lint` are clean.

## Left open

- **Ship order:** 3a first, then this branch. Apply migrations 144, 145 and 151 to `deshmap` before
  the deploy.
- **Alert after a renewed subscription:** if the browser renews or drops its push subscription
  (`pushsubscriptionchange`, or alerts turned off on `/following`), the admin row is not updated.
  It turns "gone" at the next send and is deleted, and the admin has to switch the alert on again.
  The switch shows "off" in that case.
- **Alert rows outlive sessions:** `app.admin_push` rows are not tied to the admin session (12 h).
  A browser stays switched on after sign-out until it is switched off or its subscription goes.
  Only aggregated counts are sent, never content.
- **Desktop not tested:** headless Chromium in the e2e test does not grant push, so turning the
  alert on was not exercised end to end. The route and the send are covered by the integration
  tests, and the switch's rendering by the e2e test.
- **No public route for answers:** answers are not in `/api/v1` or any download, like open reports.
  If they should be, the owner has to decide.
- **Several open reports per work:** a work page lists at most 10 answered reports (the most recently answered first).
  There is no "more" link yet.
