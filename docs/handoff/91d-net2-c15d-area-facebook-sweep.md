# 91d — Network step 2, card C15 part d: the area step, the passkey offer, the Facebook button

Card `docs/specs/network-2-sign-up/cards/15-minor-sweep.md`, items 19–29 (part b of the area step
and the passkey offer, part c of the Facebook button) and 43–45 (part d, added during the build).
Items 1–18 were built before (handoff 91b); items 30–42 are another builder's (`WaysPanel.tsx`,
`AccountPanel.tsx`, `here-now.ts`, `HereToggle.tsx`, `WhereIAm.tsx`, `PositionRow.tsx`,
`AreaRow.tsx`, `src/lib/follow/state.ts`, `contrib` words: none of them changed here).
Branch `net2-c15d-area-facebook-sweep`, from `net2-step`, merged with `origin/net2-step` before the
last push. No migration, no new dependency, no exported name changed (names added only). Fakes
only: no call reached Facebook.

## Per item

19. **Words.** `join.area.signed.out` bn "আপনি এখন ঢোকা নেই। আবার ঢুকে এলাকা বেছে নিন।", en "You are
    not signed in now. Sign in again to choose an area." `join.offer.area.full` bn: the card's
    sentence "অনুসরণের তালিকা পূর্ণ, তাই এটি অনুসরণ করা হয়নি।" replaces the old second sentence (only
    ভরা → পূর্ণ); the first, "আপনার এলাকা {place}।", stays, so the line still names the area
    (decision: the card's text is the old second sentence word for word but one). en already matched.
20. **Signed out on the area step.** A 401 `signed_out` to `POST /api/auth/area` sets a flag and
    makes closing say the signed-out line (toast) instead of the welcome. "Skip" (and "Where I am
    now"'s continue) then close the sheet: no passkey offer. A later success (signed in again in
    another tab) clears the flag and the welcome stands.
21. **Enter only on the answer to the text now in the box.** `enterChoice(state, results)`
    (`area-client.ts`, unit tested): the first result only when the search state is `done` for the
    current text; while a newer request runs the list on screen is the last text's answer (kept so
    it does not blink), and Enter did choose it. Used in `AreaChooser.tsx`.
22. **Server followed, device full.** After `followItem`, if the device list does not hold the place,
    the sheet brings the list up to date from the server (`pullFollows`, below) and asks again; only
    if it still does not hold it, the offer says `offer.area.full`. It never says "you now follow it"
    while the device list disagrees.
23. **Sign-in on `/following` with nothing on the device.** `shareFollows` now calls `pullFollows`:
    with changes waiting it sends them (the answer brings the server's list, as before); with none it
    asks `GET /api/follow` and takes the account's list. The answer is taken only onto the list the
    request left from (`readFollowState()` identity), so a follow made meanwhile (the area's) is never
    undone. No change in `state.ts` (it only uses `reconcile`, `isFollowing`, `startSync`, read only).
    `FollowingView` re-renders from the device store at once.
24. **e2e of the area step** (tests only; no real fault found beyond items 20–23, which they also
    cover): 403 `blocked`, 429, a network failure, the server's own 401 (session cookie removed),
    `followed:false` (bn, the new words), a full device list; a tampered `deshmap.lastPlace`: an id
    that is no place (offered, the server's 422 line), a record id (not offered, the search focused),
    script text (drawn as text, no element, nothing ran), a 3000-character name (no sideways scroll,
    inside the panel); X, Escape, the back button and the backdrop on the area step and on the passkey
    offer: signed in, same screen, the welcome, the sheet's history entry gone. The shot with eight
    results: the instant search (`INSTANT_LIMITS.places` 5, suggestions only when nothing matched)
    never answers more than five, so the test fulfils one search with eight real Gopalpur unions
    from `pub.place` to show the chooser's limit of eight.
    **One real fault found and fixed:** the area step's error line sits under the results, so on a
    phone a refusal after tapping one of five results was below the screen (seen in the shot). The
    step now scrolls the line into sight when it appears (`AreaStep.tsx`, an effect on `error`); the
    e2e asserts `toBeInViewport` after each refusal.
25. **Words.** `join.facebook.taken` and `join.facebook.too.many` as the card gives them; en of
    too.many "No more ways to sign in can be added to this account. Remove one first." The `contrib`
    `me.way.taken` (SPEC §5 "Way already used") is unchanged: it is the other builder's namespace and
    the card names only the `join` key.
26. **`JoinReturn.tsx`:** every `#join=` value is removed on a signed-in screen; only `done` says
    "signed in". Still imports nothing but React and the toast.
27. **`#join=name` with no proof.** `GET /api/auth/ways` now also answers `joining` (this browser
    holds a valid join proof; `readJoinCookie`). The sheet opens on the ways step always; the first
    answer opens the name step only when `joining` is true; otherwise it stays on the ways with
    `join.facebook.retry` ("Signing in with Facebook did not work. Try again.": `#join=name` only
    comes from Facebook's callback). Outside the card's file list: the ways route (one field).
28. **Tests.** Request spec: a real email-code proof (send, check) survives a Facebook answer begun
    in another browser, with a wrong state and with its own state (400 retry page, cookie unchanged),
    and the name still makes the account; `joining` true before, false after. Unit: `readFlow` is
    null for an email and a number proof (it passed before: a guard, as the shared key signs each use
    under its own purpose). The button: a `started` ref beside the busy state; two presses in one
    task started twice before (seen: 2 POSTs), once now; a real double click starts once.
29. **`facebook.ts`:** under `DESHMAP_E2E=1` (any `NODE_ENV`) a test address is honoured only on a
    loopback host (127.0.0.1, localhost, [::1]); an https host elsewhere means Facebook is not set up
    (null), never a fallback to facebook.com. Without the marker a developer's https stand-in works
    as before.
43. **Passkey prompt that ends.** `passkeyLine(problem, lang, ways)`: a cancelled prompt
    (NotAllowedError/AbortError; the browser cannot tell "no passkey here" from "closed") gets one
    neutral line naming the code ways set up: `join.passkey.not.finished` (number and email, the
    card's words), `.mobile`, `.email`, `.none` (first sentence only). Facebook is not named (the
    card's line names the code ways only). No word about any account (unit test). The e2e that said
    "nothing" now expects the line.
44. **`JoinSheetFailed` and Back.** Shown, it takes one history entry (the sheet's own marker
    `__deshmapJoin`, so a sheet opened by "Try again" finds it and adds none); Back closes it and stays
    on `/me` with the focus on the Join button; Close/Escape/backdrop take the entry with them.
45. **`alphaBalance`:** both asks send `cache: 'no-store'`; unit test reads the two `init.cache`.

## Tests

- Seen failing first: 7 new unit tests (items 19, 21, 25, 29, 43 ×2, 45); the e2e on the code
  before the fixes: 27 failed (items 20, 22, 23, 26, 27, 28 button and request, 43, 44; the eight
  results one failed for the search limit above, a test fault). Item 21's e2e was written after
  its fix (the unit test was red first). Item 28's `readFlow` unit test and the tampered-place and
  close e2e passed before (guards; item 24 is tests only).
- `pnpm typecheck`, `pnpm lint`: clean (after the last merge of `origin/net2-step`).
- `pnpm vitest run src/components/join src/components/follow src/lib/follow src/lib/auth src/lib/i18n`
  (settings loaded): 27 files, 350 passed.
- `E2E_NET2=1 E2E_PORT=3245 playwright test e2e/net2-area-passkey.spec.ts e2e/net2-facebook.spec.ts
  e2e/net2-facebook-request.spec.ts e2e/net2-join.spec.ts` after the merge: 125 passed, 15 skipped
  (request spec: desktop only), 2 failed on `goto` (page never hydrated, Chrome logged
  `ERR_NETWORK_CHANGED`: the shared machine's network), both passed on a rerun (6 of 6 with their
  other-project and other-language siblings).
- `E2E_PORT=3245 playwright test e2e/net2-off.spec.ts`: 12 passed.
- New tests send `x-forwarded-for` from 198.51.100.120–139 only; about 26 code sends per full run
  of the new area tests. Nothing reads or writes `app.send_count`.
- Screenshots (360×740 at 2×, bn and en) in the session scratch `…/scratchpad/net2/c15d/shots/`:
  `phone-*-20-area-eight-results`, `-21-area-refused-network`, `-22-area-signed-out`,
  `bn-23-offer-area-full`, `-24-tampered-*`, `-12-name-without-proof`, `-32-passkey-not-finished`,
  `-30-chunk-failed`; looked at the phone ones.

## Numbers

- No production build was made (brief). Nothing new is in the first load of `/`: `JoinSheet`,
  `AreaChooser`, `AreaStep`, `FacebookButton` are in the sheet's chunk; `JoinSheetLazy` (+ about
  0.2 KB for the history entry) and `JoinReturn` (a few bytes) are in the feed's lazy chunk, as
  handoff 91b measured them. The orchestrator's gate build should confirm 169.4 KB is unchanged.

## Files outside the card's list

- `src/app/api/auth/ways/route.ts`: the `joining` field (item 27).
- `src/components/join/AreaStep.tsx`: the error line into sight (item 24's fault).

## For the reviewer, first

1. Join on `/following` by email, then in devtools delete `dm_session` and choose an area: the line,
   then "Skip": the sheet closes with the signed-out line, no passkey offer.
2. On a second browser with nothing followed, sign in by code on `/following`: the list appears
   without leaving the page.
3. `/?pane=stories#join=name` signed out: the ways with the retry line, no name form.
4. `git diff origin/net2-step -- src/components/join/JoinSheet.tsx` (`pullFollows`, `readWays`).

## Tokens

About 0.5 M tokens (an estimate).
