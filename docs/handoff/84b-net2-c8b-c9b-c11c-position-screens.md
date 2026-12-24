# 84b — net2 C8 b, C9 b, C11 c: the position screens, the /me area and position rows, Add Facebook

Branch `net2-c8b-c9b-c11c-position-screens` (from `net2-step`). Screens only: no table, no
migration; the server side was merged before (handoffs 84, 85, 86b, 87b).

## What was built

**C9 b review fixes (done first, tests first).**
- Major: a follow by hand of a place "Keep my area" follows (`auto`) now clears `auto`
  (`applyFollowOps(db, owner, ops, { byHand })` in `src/lib/follow/store.ts`). `POST /api/follow`
  (the member's taps) passes `byHand: true`; `POST /api/push` (AlertsCard sends the whole list on
  every /following visit) does not, else every auto follow would turn into a hand follow there and
  "moving on" would leave them all behind. Two integration tests in `area.int.test.ts`: hand follow
  then off keeps it; hand follow then here moves to another place keeps it; the whole list sent
  again (no `byHand`) keeps `auto`. Seen failing with the update disabled, then passing.
- `delete.int.test.ts`: here on (through `setHere` and `storePosition`, not by hand), then
  `deleteAccount` → no position row, no `auto` follow, the account id in no column.
- `e2e/net2-position-request.spec.ts`: part a changed one check, `use:'here'` from 400
  `bad_request` to 409 `here_off` for a member with "here" off. Still a refusal, now a stricter
  one; nothing of C8a's checks was loosened. Left as it is.
- The switch takes on/off only from the server (`hereOf` on the page, `turnHere`'s answer). The
  `dm-here-now` event may only change which place is shown; its `stopped` is ignored.
- The follow line and the battery / Safari line are under the switch, bn and en.

**C8 b "Where I am now"** — `WhereIAm.tsx` (`WhereIAm`, `PlacedArea`, `Placed`). A button beside
the search (inside the search form; hidden, not dropped, while a search is typed), SPEC §5's line
under it before any tap. A press reads one fix (`getCurrentPosition`, high accuracy, 20 s,
`maximumAge` 30 s) and posts it once to `/api/auth/position` (`use:'area'`). The answer sets and
follows the upazila; `PlacedArea` says so, offers the union one tap away (the ordinary
`/api/auth/area`), and goes on (sheet: "Continue" → the passkey offer; /me: "Done" → refresh).
Refused by the browser, the server (outside, too coarse, stale, many tries), offline, signed out
or blocked: one plain line; the search keeps working.

**C9 b "Keep my area where I am"** — `HereToggle.tsx` (`HereToggle`, `HereState`). A switch
(`role="switch"`, 48 px) under the choice in the sheet and on /me, SPEC §5's line, the follow line
and the battery / Safari line under it. On: one fix read during the press (refused → stays off,
nothing asked of the server), `turnHere(true)`, `sendHere(fix)`; shows "Here now: <place>" (or
"kept but not followed" at the 200 cap, or "on, but no place yet" + why). Off: `turnHere(false)`,
"the stored position was deleted". `here-now.ts` is imported on the first press only.

**C11 c /me.** Review majors first: "later on your account page" is now true for the area and the
passkey; the new line under `area.helper` (`join.area.follows`) is in the sheet and on /me.
- `AreaChooser.tsx` (`AreaChooser`, `AreaChooserProps`): the chooser cut out of `AreaStep` (offered
  place, search, results, a slot for WhereIAm). The sheet and /me draw this one component; on /me it
  is loaded with `next/dynamic` on the press (fetched on pointer-down / focus).
- `AreaRow.tsx` (`AreaRow`): the area or "none", Choose / Change, the chooser, HereToggle.
- `PositionRow.tsx` (`PositionRow`): only "Stored, last sent <date, time>" or "No position stored";
  "Delete it" → `DELETE /api/auth/position` (also turns "keep" off), stops this tab's sender,
  refreshes (the switch follows the page's new word).
- `src/app/me/page.tsx`: two sections after the account one (`me-area`, `me-position`, h2 like the
  account's), only for a signed-in member with DESHMAP_NET_SIGNUP on; `areaOf`, `hereOf`,
  `positionInfo` (only when it was sent, never the point).
- Add Facebook: `FacebookButton purpose="add"` at WaysPanel's seam (not while an email or number is
  being added); `contrib.me.way.add.facebook`; the account section's ClientMessages carries `join`
  for a member.

## Other files touched, and why
- `area-client.ts`: `PLACE_BUTTON` moved here (shared by the chooser and PlacedArea, so WhereIAm
  does not pull the chooser into /me's first load).
- `position-client.ts` (+ test): the one-shot read and the lines, shared by both controls.
- `PositionWords.tsx`: the sheet carries only `join`; the position labels are contrib keys
  (/privacy reads them), so in the sheet the contrib words come in their own chunk for the language
  read (CameraPane's way), with a stand-in of the button's height until then.
- `JoinSheet.tsx`: one prop, `onPlaced={(area) => afterArea(step.welcome, area)}`.
- `src/app/api/follow/route.ts`: `byHand: true`.

## Decisions
- In the sheet the switch does not `router.refresh()`: the refresh re-rendered the join button as
  signed in and closed the sheet mid-step (seen in e2e). The sheet's own finish refreshes, and then
  Panes starts the sender. On /me it refreshes.
- "Where I am now" then the union: the upazila stays followed too (setArea never unfollows an old
  area); the member can unfollow it on /following.
- The leftover of `byHand` on `/api/follow`: a device that stopped syncing and starts again
  (`startSync` re-sends its list as adds) turns its known auto follows into hand follows. That errs
  toward keeping a follow, never toward losing one.
- The words for the battery / Safari note say "some phones, such as iPhones".

## Checks
- `pnpm typecheck`, `pnpm lint`: pass (after merging `origin/net2-step`, which brought C12b).
- `pnpm vitest run src/components/join src/components/follow src/components/contrib src/lib/follow
  src/lib/auth src/lib/i18n`: 27 files, 304 tests pass (new: `position-client.test.ts`, 4 tests:
  every line is a contrib key in both languages; no `watchPosition`, one `getCurrentPosition` in
  all the position screens' code; no storage or console call in them).
- Integration (`vitest.int.config.ts`) `area.int`, `delete.int`, `follow/store.int`: 38 pass
  (3 new).
- `E2E_NET2=1 E2E_PORT=3241 playwright test e2e/net2-position.spec.ts e2e/net2-area-passkey.spec.ts
  e2e/net2-account.spec.ts`: 74 passed, phone and desktop. `net2-position.spec.ts` is new: 14
  tests a project (the sheet's lines before any tap and no read on load; granted → upazila,
  followed, union one tap away, the point only in one POST body and not in storage or the page;
  refused → one line, the search still chooses; the switch on → place followed `auto`, off →
  position deleted; /me none → chosen by search, changed by "Where I am now", stored row, delete;
  the switch from the server's word, deleting the position turns it off; the sheet's two promises
  kept on /me (area chosen, passkey added with Chrome's virtual authenticator); Add Facebook with
  the fake → "Connected", bn and en; a visitor and a member with it off read and send nothing).
  Network addresses 203.0.113.120–139 at random (the code limit is ten an hour per address: two
  earlier runs met a 429 when the addresses were handed out in order).
- `E2E_PORT=3241 playwright test e2e/net2-off.spec.ts`: 12 passed.
- First-load JS (prod build, `next start`, every `<script src>`, gzip -9), after the merge:
  `/` 173,579 B = 169.51 KB (handoff 86b: 173,421 B = 169.36 KB; none of these cards' components is
  in its 11 files, so the +158 B came with the other merges); `/me` (member) 176,781 B = 172.64 KB
  (handoff 87b: 166.1 KB; includes C12b's DeleteAccount, which shares a chunk with AreaRow and
  PositionRow). The chooser and WhereIAm are not in `/me`'s first load (loaded on the press).
- Screenshots of every state, 360 × 740, bn and en: scratch `net2/c8b/phone-*.png` (32), looked at.

## Reviewer: try first
1. /me as a member: Change → "Where I am now" with a granted made-up position → the upazila, the
   union one tap away; then "Delete it" and watch the switch turn off.
2. The sheet: turn the switch on, then off, then finish the sheet; the map should start sending.
3. `applyFollowOps` `byHand` and the AlertsCard path (`/api/push`): an auto follow must stay auto
   after a /following visit.

Tokens: about 1.1 M tokens processed in all, over two context windows (an estimate: no meter in the session).
