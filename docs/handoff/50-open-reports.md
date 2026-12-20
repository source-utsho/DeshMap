# 50 — Card 3a: open reports ("None of these")

Branch `card-3a-open-reports` from `main` (0dc99bf). A photo that is of none of the works listed can
be sent anyway, as an open report: about no work, with what it shows, the road the phone is on and
its union, pourashava or city corporation. Pending until a moderator approves it; then shown to all
as from a citizen, on its own page, on its area's page and under its road in the capture flow. No
gate opened, nothing written to the live `deshmap` database, no deploy.

**Migration 144 is not applied to `deshmap`.** The ship step runs `pnpm db:migrate` before (or with)
the deploy: from this branch on, `/api/roads` reads `app.contribution.place_id` / `road_code` for every
tile, so without 144 the road lines of the capture flow fail, not only the open reports.

## What was built

- **Store** (`db/migrations/144_open_reports.sql`): kind `open` in `app.contribution`, `record_id`
  nullable for it only, `place_id` (`UN-`, `PS-`, `CC-`), `road_code`, the attached position in the
  pin's `lng`/`lat`/`accuracy_m` (no zoom), `photo_shows` required; checks for each of these and two
  partial indexes (approved open reports by place, by road).
- **Rules** (`src/lib/contrib/open-report.ts`, unit-tested): `openReportWhere`, `openReportLeaves`
  (what the screen says is sent and what stays), `canAttachPosition`, `openReportAccess`, ids and
  `openReportPath`; `keptRoad` / `NO_ROAD` in `src/components/capture/road-snap.ts`.
- **API**: `POST /api/contrib` `{kind: 'open', photos, shows, placeId, roadCode?, position?}`; the
  place and road are checked against `pub` (`no_such_place`, `no_such_road`), the position must be
  inside Bangladesh and ± 1 km or better. It is cleared at the moderator's decision and on withdraw.
- **Moderation**: the `/admin` queue card shows the place (link), the road with its code and the
  attached position (coordinates, accuracy, inside the area or not, OpenStreetMap link) or "no
  position attached"; approve, reject with a reason, remove — the existing actions.
- **Capture flow**: "None of these" under the works; the open mode (`OpenReportWhere.tsx`): tag,
  Where (road, area from `AreaFinder`), the switch, "What will be sent"; required type tap; the
  sent screen links the report. The road block lists the road's approved reports in both modes.
- **Pages**: `/open-report/[id]` (noindex; pending: author and moderators, else 404), the place
  page section `PlaceOpenReports` (union, pourashava, city corporation), `/me` cards link the
  report. Road tiles carry each road's newest three reports and the total.
- Words: `capture.open.*`, `capture.road.reports*`, `contrib.open.*`, `contrib.kind.open`,
  `admin.item.open.*`, `admin.item.kind.open`, `place.openReports.*`, in bn and en.

## Decisions not in the brief

- The area is required, the road optional: every point in Bangladesh has a union, pourashava or
  city corporation, not every one a road (and at a junction the phone cannot tell which).
- The type tap is required for an open report and shown publicly with it (on the photo flow it stays
  optional and moderators-only): without a work, it is the only word on what the photo is of.
- At a junction no road is chosen for the person; "Not on these roads" is always offered. A single
  road is kept by default and can be unticked.
- "Also send my exact position" is offered only on a fix of ± 1 km or better (the server holds the
  same bound), shown to moderators only, and cleared at the decision and on withdraw — as the
  photo's stored place already was.
- Places of any status are accepted as long as they are of the three tiers (the outline files may
  be a little older than `pub.place`); the place page of a retired place redirects to its successor
  in any case.
- A report is listed (place page, road) only while at least one of its photos is up; its own page
  says when all were taken down.
- Road tiles carry the reports whatever the `road_named` gate (they are citizens' items, not the
  name matching that gate guards), and are not fetched by road code, so the server never learns
  which road the phone is on. A tile with reports is cached five minutes, else an hour as before.
- Reports are listed only on their own area's page, not rolled up to upazila or district pages.
- The wording is "citizen" / "নাগরিক", as the existing `contrib.media.*` words say it ("from a
  visitor" in the brief).
- Open reports are left out of `/api/v1`, the OCDS file and every download: those read only `pub`
  (checked by grep: no open-data path reads `app.contribution`).
- The before / during / after tag stays on the open report (same photo rules as a photo set).

## What was measured

- At 360×740 the open mode, the report page and the place section fit the screen (the e2e test
  checks `scrollWidth ≤ 360`); screenshots `e2e/screenshots/c3a-*.png` (git-ignored).
- On the Patgram LGED road 152703068 at (89.068871, 26.370819) the phone keeps that road and finds
  Jagatber union (`UN-848`) from the outline files; the whole e2e journey (send, approve, report
  page, union page, the road in a second visitor's capture flow) runs in 16–37 s on the dev server.
- Tests: `pnpm vitest run src/lib/contrib src/components/capture src/components/place src/lib/i18n`
  165 passed; `pnpm test:int src/lib/contrib src/lib/data/capture.int.test.ts` 34 passed (4 files);
  `E2E_PORT=3244 pnpm test:e2e e2e/open-report.spec.ts` 1 passed (phone; desktop skipped) against
  the scratch database `deshmap_card3a` (dropped afterwards); typecheck and lint clean.

## Left open

- Migration 144 must be applied to `deshmap` by the ship step before the code is live (above).
- The gallery button ("capture-pick") is still in the capture flow, against the owner's "live camera
  only" ruling; not this card's.
- Blur, the local model, auto-approve and paid AI checks of open reports are not built (as asked).
- An open report cannot be sent from `/contribute` (there is no work there); only from the capture
  flow.
- No count of open reports appears in any figure or on the map, by design; whether the map should
  ever show an area's open reports (as a shaded place, never a pin) is for the owner.
