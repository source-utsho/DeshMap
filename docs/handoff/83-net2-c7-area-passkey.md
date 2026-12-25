# 83 — Network step 2, card C7: the area step and the passkey offer

Card `docs/specs/network-2-sign-up/cards/07-area-passkey.md`. Branch `net2-c7-area-passkey`, cut
from `net2-step` (474cf60) and merged with `origin/net2-step` once (C15a and the review notes; no
conflicts). Checks: B6, B7, B8, B15. No migration, no new dependency.

## What was built

- `src/components/join/area-client.ts` (pure, unit tested): `AREA_CHOICE_TIERS` (the server's
  `AREA_TIERS` again; the test reads `src/lib/auth/area.ts` as text and fails if they differ),
  `isAreaChoice`, `AreaChoice`, `offeredPlace(lastPlace)` (none for a division, the country or a
  nameless place), `areaResults(searchAnswer)` (places then near spellings, area tiers only, once
  each, at most 8), `areaLine(place, lang)` ("কাপাসিয়া উপজেলা, গাজীপুর"), `areaProblemLine`,
  `offerProblemLine`, `registrationProblem(error)` (NotAllowed/Abort → cancelled, InvalidState →
  already_registered).
- `src/components/join/AreaStep.tsx`: helper line (SPEC §5 words), the offered place as one tap
  (focused), a search field on `useInstantSearch` (the search overlay's own GET /api/search),
  result buttons with where each lies, searching / none / failed-with-retry lines, the error line,
  "Skip for now" and "you can choose later". Seam comments for **C8 b** (`WhereIAm.tsx` beside the
  search, `contrib.position.whereNow`) and **C9 b** (`HereToggle.tsx` under the choice,
  `contrib.position.keepHere`).
- `src/components/join/PasskeyOffer.tsx`: exports `ChosenArea {place, followed}`. A line naming the
  area chosen (and that it is now followed, or that the follow list was full), the lead, "Add a
  passkey" (primary), "Not now", "you can add one later".
- `src/components/join/JoinSheet.tsx`: steps `{at:'area'; welcome}` and
  `{at:'passkey'; welcome; area}`; titles; at the C6 seam a created account goes to `area` (a sign-in
  of an existing account finishes as before). Once the account is made, `done.current` already holds
  the welcome toast and refresh, so X / Escape on either new step still shows the member.
  `chooseArea` posts `/api/auth/area` and, when the server followed it, `followItem('place', id)` on
  the device. `afterArea` goes to the offer only when `browserSupportsWebAuthn()`, else finishes.
  `addPasskey`: register options `{}` → `startRegistration` → verify → finish; a cancel or failure
  shows a line and stays. `shareFollows()` (startSync + flush) runs when an account is made and in
  every `finish`: a device that signs in in the sheet keeps its follows with the account from then on.
- Words: `join.area.*` and `join.offer.*` in `bn/join.ts` and `en/join.ts`.
- `src/components/follow/FollowingView.tsx` (one line, outside the Touch list): the sync effect read
  `sync` from before it called `startSync`, so a device with nothing followed that had just signed in
  did not take the server's list until its next visit. Dev hides it (StrictMode runs the effect
  twice); on `next start` the second-device test was red before the fix and green after.
- `e2e/net2-area-passkey.spec.ts` (E2E_NET2=1); `e2e/net2-join.spec.ts` `finishName` now passes the
  area step and the offer by.

## Checks, and how known

- `pnpm vitest run src/components/join src/lib/i18n src/components/follow`: 79 passed (area-client 13).
- `pnpm typecheck`, `pnpm lint`: clean.
- `E2E_NET2=1 E2E_PORT=3241 pnpm test:e2e e2e/net2-area-passkey.spec.ts e2e/net2-join.spec.ts`,
  phone and desktop: 42 passed (14 of the new spec, 28 of net2-join), before and after the merge.
- `E2E_PROD=1` (next build && next start) second-device test, phone and desktop: red before the
  FollowingView fix (2 failed), 4 passed after.
- `E2E_PORT=3241 pnpm test:e2e e2e/net2-off.spec.ts` (switch off): 12 passed.
- First-load JS of `/` on a production build with both switches on (every `<script src>`, gzip -9):
  **169.3 KB before, 169.3 KB after**, 11 files both times. Everything new is in the lazy join chunk.
- Screenshots at 360×740, bn and en, of the offered place, a search, no match, a refused area, the
  offer with and without an area, a failed add: looked at; the browser's own search clear button was
  hidden as in SearchOverlay.

What the e2e spec proves: B15 (the feed's place U-166 offered first; Toke union and Amtali
pourashava found with their place line; no division result; no match line); B7 (the chosen area is
the account's and is followed on the server; unfollowed on /following it stays gone after reload and
the area stays; a second device signing in by code sees the name, the area as its opening place and
the follows; a third device's own follow becomes the account's and reaches the second); B8 (the offer
once after joining; a passkey added with a virtual authenticator; signing back in with it shows no
offer; a browser without WebAuthn is not offered one); B6 (the area skipped: no area, no follow).

## Different from the plan, and why

- The offered place is read from `deshmap.lastPlace` in every case (HomeShell writes it on every
  change of view), not handed in by JoinButton/FeedPane: those files are C10b's, and the stored value
  is the view's place on the feed and the last map place elsewhere.
- Following started to sync on sign-in in the sheet (`shareFollows`). Without it, a member unfollowing
  the new area on /following within the first second could see it come back (the device had not
  synced, so the unfollow was not queued, and the first sync took the server's list).
- The FollowingView fix is outside the Touch list; it is what makes B7 true on a production build.

## Left open

- FollowingView syncs only on mount: a member who signs in from the /following page itself sees the
  account's list after the sheet's refresh only on the next visit to the page (the second-device test
  goes to /following again). A sign-in outside the sheet on a device that never synced can, in the
  first second on /following, lose an unfollow made before the server answered.
- Area errors (`not_a_place`, `blocked`, `signed_out`) are shown; only `not_a_place` is tested (faked
  with `page.route`). A cancelled passkey prompt is unit tested, the e2e fakes a failed options call.

## For the reviewer, first

1. On a phone, join from the feed of an upazila: the upazila is offered and focused; search a union by
   its Bangla name; choose it; the offer names it; "Not now"; /following lists it.
2. Close the sheet with X on the area step: the screen should refresh signed in with the welcome.
3. `git diff 474cf60 -- src/components/follow/FollowingView.tsx src/components/join/JoinSheet.tsx`.
