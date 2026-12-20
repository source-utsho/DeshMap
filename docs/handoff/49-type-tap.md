# 49 — Card 2: the type tap ("What does the photo show?")

Branch `card-2-type-tap` from `main` (b72a13c). Right after the photo, the capture flow asks what it
shows; the tap narrows the flow's lists of works to that kind and goes with the photo set, for
moderators only. No gate opened, nothing written to the live `deshmap` database, no deploy. Migration
143 is **not applied to `deshmap`**: the ship step applies it (`pnpm db:migrate`) before the code goes
live, or every photo set sent with a tap fails with a database error.

## What was built

- **Migration** `db/migrations/143_photo_shows.sql`: `app.contribution.photo_shows text`, nullable,
  `check (photo_shows in ('road', 'bridge_culvert', 'drain', 'building', 'other'))`, and
  `contribution_photo_shows_photos check (kind = 'photos' or photo_shows is null)`. In the 142–149
  range (round 2 contributions additions).
- **Rule** `src/lib/contrib/photo-shows.ts` (unit-tested beside it): `PHOTO_SHOWS`, `isPhotoShows`,
  `photoShowsWork(shows, workType)` — the one place the tap is mapped to `pub.work.work_type`:
  - road → `road`; bridge or culvert → `bridge_culvert`;
  - drain → `water_sanitation`, `irrigation_embankment`;
  - building → `building_education`, `building_health`, `building_other`, `religious_community`,
    `market_ghat`;
  - always kept: no tap, "something else", a null or unknown type, and the types that name no object
    (`other`, `repair_maintenance`); goods and services (vehicles, IT, medical, food, consultancy,
    electricity) are hidden by every site tap.
  The test checks each site type goes to exactly one tap, and that `PHOTO_SHOWS` is the migration's
  check list (it reads the SQL file).
- **API and store**: `photosBody` takes an optional `shows` (`z.enum(PHOTO_SHOWS).nullish()`);
  `createContribution` writes it on photo sets only; `listQueue` returns it as `QueueItem.photoShows`.
  It is deliberately **not** on `Contribution`, which `/me`, work pages and the public lists use, so
  nothing but the moderation queue can show it.
- **The tap** `src/components/capture/PhotoShowsTap.tsx`: five 56 px buttons, two to a row, an icon
  each (the map's work-type drawings), "something else" across the last row; the ARIA radio pattern
  of `SiteConfirm` (one tab stop, arrow keys, a second tap clears). Shown once a photo exists, above
  "Which work". Optional: it never holds back "Send".
- **The flow** (`CaptureFlow.tsx`): one `keep` filter from the tap is applied to all three lists —
  works near you (`/api/near`), works that name the road (`roadWorks(…, keep)` in `road-snap.ts`, which
  now also returns `hidden`), and the search (all results are kept; the first six that pass are
  listed). Under "Which work" a line says what is shown and how many are hidden, with "Show all works"
  (and "Show only this kind again" to go back). The chosen work is never hidden. A work the flow chose itself
  (the nearest within 300 m) that a new tap rules out gives way to the nearest one kept, or to none;
  a work the person chose, or the one the page was opened for, stays. The re-choice happens in the tap
  handler, not an effect (the React lint rule forbids setState in an effect body).
- **Admin** `QueueItemCard`: above the photos, "The sender says the photos show: Bridge or culvert"
  and "Their own choice; not checked." (`data-testid="review-shows"`).
- **Words** in `capture` (`shows.*`) and `admin` (`item.shows`, `item.showsNote`), bn and en.
- **Tests**: `photo-shows.test.ts` (7), `road-snap.test.ts` (+1: the filter, and the chosen work is
  never hidden), `store.int.test.ts` (+1: stored and read back for the queue only, null without a tap,
  not on the author's list, the check constraints), `e2e/photo-shows.spec.ts` (new, phone).

## Decisions not in the brief

- "Find it" in the brief is read as the flow's own search ("অন্য কাজ খুঁজুন" / Find another work). The
  live map's Find it dialog (`FindIt.tsx`) comes before any photo, so there is nothing to tap there;
  it is not filtered.
- The tap is optional and only appears once there is a photo; a second tap clears it.
- "Something else" hides nothing and shows no filter line.
- Works of an unknown type, `other` or `repair_maintenance` are never hidden (repair works are
  mostly roads and buildings, and the type says nothing of which).
- `market_ghat` and `religious_community` count as building; drain covers water and sanitation and
  irrigation and embankment works (canals, sluices, drains).
- "Show all works" turns the narrowing off but keeps the stored tap: what the photo shows does not
  change because the person wanted to see other works.
- Labels follow the page's language (bn or en), not both at once, like every other button.
- `QueueItem` only, not `Contribution`: the author does not see their own tap in `/me` either.
- The e2e test needs migration 143, so it skips itself on a database without the column and was run
  against a scratch database (`X4_DB=deshmap_card2 scripts/x4-scratch-db.sh create`, migrated,
  localized; dropped afterwards).

## What was measured

- `pub.work` by type (20 Dec), which the mapping was chosen against: road 263,253 · repair and
  maintenance 241,140 · other 111,590 · building education 88,912 · IT and office 86,755 · water and
  sanitation 80,484 · vehicles 72,021 · electricity 67,834 · religious and community 56,852 ·
  irrigation and embankment 55,196 · building other 51,005 · consultancy 32,793 · bridge and culvert
  26,602 · medical 19,206 · food and relief 15,549 · building health 10,003 · market and ghat 9,741.
  So about 352,000 works (repair, other) are never hidden by any tap; 26,602 stay after "bridge or
  culvert" beside them.
- At 360×740 the five buttons are 56 px or taller and inside the screen (the e2e test checks the
  boxes); "সেতু বা কালভার্ট" wraps to two lines in its half-width button, the rest fit on one.
- On the Patgram LGED road with the three stubbed road works and three stubbed search results, the
  bridge tap hides 4 (two road works naming the road, two search results) and says so
  (`e2e/screenshots/c2-type-tap.png`); the moderator's card at 360 px shows the tap above the photo
  (`c2-admin-shows.png`).
- Tests: `pnpm vitest run src/lib/i18n src/lib/contrib src/components/capture` 134 passed;
  `pnpm test:int src/lib/contrib/store.int.test.ts` 8 passed; `pnpm test:e2e e2e/photo-shows.spec.ts
  --project=phone` 1 passed (15 s) on the scratch database `deshmap_card2`; typecheck and lint clean.

## Left open

- The gallery button ("capture-pick") is still in the capture flow, against the owner's "live camera
  only" ruling of 20 Dec. Not this card's; left for the card that removes it.
- The local model that would check the tap against the photo is for later (not built, as asked).
- Migration 143 must be applied to `deshmap` by the ship step before the code is live.
- The search route's instant mode returns at most five works, so after a narrow tap the search may
  list fewer than it could; a type-aware search (`type` in `/api/search`) would fix it if it matters.
