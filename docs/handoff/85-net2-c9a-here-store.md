# 85 — net2 C9 part a: "Keep my area where I am", kept and sent

Branch `net2-c9a-here-store` (from `net2-step`, merged with it again before the last push). Card
`docs/specs/network-2-sign-up/cards/09-keep-my-area.md`, part a only (SPEC B31, B34, B35; PLAN §2 n).
No toggle and no words: `HereToggle.tsx` and its screen are part b.

## What was built

- `src/lib/auth/area.ts`: `hereOf(accountId, db?) → { on, place: LastPlace | null, setAt: ISO | null }`
  and `setHere(owner, change, db?)`, one transaction each under the follow lock (`follow:<account>`)
  and a row lock on the account:
  - `{ on: true }`: the flag only (refused `blocked`).
  - `{ placeId }` (needs `owner.identityId`): refused `here_off` unless on, `blocked` when blocked,
    `not_a_place` for anything that cannot be an area. Sets `here_place_id`, `here_set_at = now()`,
    deletes every other `auto` place follow of the account, follows the place with `auto = true`
    unless it is already followed (by hand, or as the area: those rows stay unmarked and are never
    removed). At the cap (200) the place is kept and not followed.
  - `{ on: false }`: deletes the `app.member_position` row, every `auto` place follow, and clears
    `here_on / here_place_id / here_set_at`, in the same transaction. Allowed when blocked.
- `src/lib/auth/position.ts`: `POSITION_USES = ['area', 'here']`. `use: 'here'` → the upazila (else
  district) of the point goes through `setHere({placeId})` and the position is stored, in one
  transaction; the answer is `{ ok, use: 'here', here: LastPlace, followed }`, never the point.
  `deletePosition` now goes through `setHere({on:false})`, so the account page's delete also clears
  the place and the auto follow.
- `src/app/api/auth/position/route.ts` (C8a's): the `here` answer `{ ok, here, followed }`; `409
  here_off` while the toggle is off.
- `src/app/api/auth/here/route.ts` (new): `POST { on: boolean }` (strict, 64 bytes). Switch off → 404;
  limit `posIp`; not own page → 403 `not_own_page`; bad body → 400; signed out → 401 `signed_out`;
  on while blocked → 403 `blocked`. Answers `{ ok: true, on: true }` or `{ ok: true, on: false,
  deleted: boolean }`.
- `src/components/join/here-now.ts` (new, a lazy chunk): `shouldSend`, `usable`, `sendHere`,
  `turnHere`, `startHereNow`, `stopHereNow`, `HERE_EVENT = 'dm-here-now'`. Reads one low-power fix
  (`enableHighAccuracy: false`, `maximumAge: 0`) a minute after the last read ended, only while the
  tab is visible and only when `navigator.permissions` already says `granted` (never a prompt; no
  Permissions API = nothing). Sends the first fix of an opening, then only after 250 m and a minute.
  Stops itself on 401/403/409; hidden = no timer, a late fix is dropped.
- `src/components/shell/Panes.tsx`: with `signup.here`, imports the module on demand and starts it;
  the cleanup stops it. A new place moves the map (`selectPlace`) only while the map still shows the
  place DeshMap opened on: once the member moved it, or while the live map holds the camera
  (`[data-live]` not `off`), the place is only kept for the next opening. Before the opening place
  has shown, it waits for it.
- `src/app/page.tsx`: one line: `signup.here = true` for a signed-in, unblocked member with it on.

## For part b (HereToggle.tsx)

Import from `@/components/join/here-now` (lazily, inside the toggle's own chunk):

- On: read a fix in the tap (`getCurrentPosition`, the prompt is allowed here; refused → say so and
  leave it off), then `turnHere(true)` → `{kind:'on'}`, then `sendHere(position)` →
  - `place` `{place, followed}`: show "here now: <place>" (followed false = at the 200 cap: say the
    place is kept but not followed); then `router.refresh()` so page.tsx sets `signup.here` and the
    sender starts.
  - `refused` `outside | too_coarse | stale | rate_limited…`: on, but no place yet: say why.
  - `off` (409: it went off meanwhile), `signed_out`, `blocked`, `network`: say so; no retry loop.
- `turnHere(true)` other answers: `signed_out` (show sign-in), `blocked` (the blocked notice),
  `refused` (e.g. `not_own_page`, `bad_request`), `network` (offline: leave the toggle as it was).
- Off: `turnHere(false)` (stops the sender at once, before the request) → `{kind:'off', deleted}`;
  then `router.refresh()`. Say the position is deleted (whether or not one was kept).
- State to show: `hereOf` on the server (`{on, place, setAt}`); in the page, `HERE_EVENT` on
  `window` carries `{state:'place', place}` or `{state:'stopped'}`.

## Checks (all pass)

Run after merging `origin/net2-step` again (typecheck and lint clean):

- Unit: `here-now.test.ts` 6, `position.test.ts` 7, `src/lib/legal/facts.test.ts` 15: 28 passed.
- Integration (`vitest.int.config.ts`): `area.int` (9 new for setHere/hereOf), `position.int` (3 new
  for B31, `here_off`), `delete.int`: 37 passed.
- e2e, `E2E_NET2=1`, port 3244: `net2-here.spec.ts` run twice over on phone and desktop, 28 of 32
  passed; the 4 failures were one step of "a place the member chose stays" (a reload in the same tab
  is not a new visit, so the start place did not reopen: the test's fault). Fixed to open a new tab,
  then that test twice over on both: 4 passed. Earlier: `net2-here` + `net2-position-request` +
  `net2-area-open` 45 passed (before the timer fix); `net2-off.spec.ts` (switch off) 12 passed.
- First-load JS of `/` (one prod build, `e2e/map-budget.spec.ts`, E2E_PROD=1, desktop): switch off
  169.2 KB, switch on 169.2 KB (handoff 79: 169.2 / 169.2). The sender is its own chunk, 1.4 KB gzip,
  loaded only for a member with it on.

## Done differently from the plan, and why

- The fix comes from here-now's own one-shot low-power read, not from a listener added to the live
  map (`follow.ts` and `applyFollowOps` untouched): the smaller step. `maximumAge: 0`, not 30 s: a
  kept fix can be a minute old and Chromium serves its cached one, so the move rule did not hold.
- Reads are a minute after the previous read ended (a chained `setTimeout`), not a fixed
  `setInterval`: with a fixed beat, a send at the end of one read was always a few ms short of a
  minute at the next beat, so moving waited two minutes.
- `deletePosition` now calls `setHere({on:false})` (also clears the place and auto follow, under the
  same locks) instead of its own single statement.
- C8a's files changed: the position route (here answer, 409) and two tests that pinned
  `use:'here'` as invalid (`position.test.ts`, `e2e/net2-position-request.spec.ts` → 409 `here_off`).
- The e2e checks "kept for the next opening" in a new tab: the start place reopens once per visit
  (per tab), so a reload in the same tab stays where the member put the map.
- The store code (setHere, hereOf, the 'here' branch) was written before its tests, not after.

## Reviewer: try first

1. Turn it on, send a `use:'here'` position, then `POST /api/auth/here {on:false}`: no row in
   `app.member_position`, no `auto` follow, `here_*` null, and `columnsHolding` finds the point
   nowhere; a follow of the same place made by hand before is still there.
2. A visitor and a member with it off: open `/`, press near me, let the live map run: no request to
   `/api/auth/position` and no chunk holding `dm-here-now` (B35).
3. Position not granted yet (fake permissions `prompt`): nothing asks and nothing is sent.
4. The race: turning off while a read is in flight drops the late fix (`stopped` checks in `tick`);
   and `setHere` takes the follow lock before the account row, the same order as the follow code.
