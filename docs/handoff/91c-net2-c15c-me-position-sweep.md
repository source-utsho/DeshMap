# 91c — net2 C15 part c: the ways on /me and the position screens (items 30–42)

Branch `net2-c15c-me-position-sweep` (from `net2-step`, merged with `origin/net2-step` again before
the last push). Card `docs/specs/network-2-sign-up/cards/15-minor-sweep.md`, items 30–42 only.
No migration, no new dependency. Items 37 and 38 were done first, tests first.

## Per item

- **37 (position rule).** No tab sends a position after "keep" is off, after sign-out or after
  deletion.
  - `src/components/join/here-stop.ts` (new): `HERE_CHANNEL = 'dm-here-stop'`, `HERE_STOP = 'stop'`,
    `broadcastHereStop()`. The message is the bare word: no position, no account id; no storage.
    Its own small file, so the account page can say it without loading the sender.
  - Said before the request by: `stopHereNow()` (turning "keep" off through `turnHere(false)`),
    `PositionRow` (deleting the stored position), `AccountPanel` sign-out, `DeleteAccountPanel`.
    Those are the only browser places that end it (grep of `/api/auth/logout`,
    `/api/auth/account/delete`, `DELETE /api/auth/position`; a unit test walks `src/components` and
    fails if a new one appears without the call). The admin sign-out is a moderator session, not a
    member's.
  - `here-now.ts` (still a lazy chunk; the only listener, inside `startHereNow`): stops on the word.
    Fallback: where `BroadcastChannel` is missing it asks before every read; otherwise it asks
    after the tab was hidden or when more than `STALE_MS` (3 minutes) passed since the last read
    (a sleeping tab's timers do not run). No answer = no read that tick.
  - The ask: **new** `GET /api/auth/here` → `{ on }` only (`no-store`, 401 signed out, `{on:false}`
    blocked, 404 with the switch off). No existing address answered `here_on`: `GET /api/auth/ways`
    is "no account data" by design, so I did not put it there.
- **38.** `contrib.position.whereNow.kept` under the button's lead (sheet and /me, in WhereIAm, also
  in its `aria-describedby`). bn uses the page's real title: “আমার পাতা” থেকে … (the card's
  “আমার অ্যাকাউন্ট” পাতা is not the title); en by its title too, “My page” (fix round). SPEC §5 has the row
  "Where I am now, what is kept (orchestrator's wording, owner-changeable)", same commit; a unit test
  keeps the words and SPEC equal. `contrib.me.position.lead` now ends "Deleting it turns “Keep my
  area where I am” off." and stands before the button (its `aria-describedby`).
- **39.** `startSync` marks its adds `resend: true` (`FollowOp.resend?: true`, kept by `parseState`,
  accepted by `followOpSchema` as `true` only); `applyFollowOps` clears `auto` only for ops without
  it. A later tap on the same item replaces the re-send, unmarked (the existing `queue`).
- **40.** `contrib.position.union.stays` "{place} stays in what you follow." under the union
  button, only when the upazila was followed (not at the 200 cap).
- **41.** WhereIAm and HereToggle: one always-mounted `role="status"` and one `role="alert"` each
  (HereToggle: the place line is an always-mounted status too). PositionRow had the same flip:
  done there too (`position-line` status, `position-problem` alert). bn `position.blocked` reworded.
- **30.** WaysPanel focus: the list heading (`ways-heading`, `tabIndex=-1`) after a remove or an add;
  the opening button after cancelling an add or a remove.
- **31.** `wayLabel()` (ways-client): each remove button's name is "Remove: kind, shortened value,
  Added <date>"; the confirmation shows "value · Added <date>" above the question; the row being
  confirmed has `data-confirming="true"` and the `surface-2` background (the list now clips to its
  rounded border).
- **32.** `POST /api/auth/way/add` takes the `way:acct` hit before the code (a full count refuses
  before the code is used up) and gives it back for a blocked member, a way not set up and every
  code refusal. Removes still count. The e2e that counted 20 wrong-code tries now checks they never
  stop a remove.
- **33.** Signed out on `/me#join=…` with no Join button (sign-up not live), AccountPanel removes the
  fragment. With sign-up live, the Join button already removed it (the new e2e passed before and
  after): the change covers only the no-Join case, which no e2e server here can show.
- **34.** AccountPanel loads WaysPanel with `next/dynamic` (server-rendered): the rows are in the
  HTML, nothing flashes; a signed-out /me loads no script holding it (e2e checks both).
- **35.** bn "DeshMap-এর".
- **36.** e2e: `/me` with `RSC: 1` (and the HTML) holds no full address or number, email and mobile;
  `Cache-Control` has `no-store` and no `s-maxage`. Passed before the change too (a guard test). Run
  on the dev server here; it is ready for `E2E_PROD=1` at the gate.
- **42.** `e2e/net2-me-budget.spec.ts` (named net2-* so it runs under `E2E_NET2=1`; production build
  only, desktop once): /me signed out and as a member, measured as `map-budget` measures `/`.
  Limits `ME_SIGNED_OUT_KB = 168`, `ME_MEMBER_KB = 175`: placeholders for the orchestrator to set from
  the gate's numbers plus 2 KB. Not run on a production build (none made); its mechanics were run
  once on dev with the skip lifted (the page, the member's ways panel, the sum).

## Files outside the card's list, and why
`src/app/api/auth/here/route.ts` (+ test: the GET), `src/components/join/DeleteAccountPanel.tsx`
(one call), `src/lib/follow/types.ts`, `schemas.ts`, `store.ts` (item 39's flag),
`src/lib/auth/area.int.test.ts`, `src/app/api/auth/way/add/route.test.ts` (new),
`e2e/net2-ways-request.spec.ts` (the old count test), `docs/specs/network-2-sign-up/SPEC.md` (§5 row),
`e2e/net2-delete.spec.ts` (one line: after merging C15b, whose item 14 draws the bn preview code in
Bangla digits, its bn joins failed reading `\d{6}`; it now reads them back as C15b did in
`net2-area-passkey`).

## Checks
- `pnpm typecheck`, `pnpm lint`: clean after the merge.
- `pnpm vitest run src/components/join src/components/contrib src/components/follow src/lib/follow
  src/lib/auth src/lib/i18n src/app/api/auth/here src/app/api/auth/way` (settings loaded): 30 files,
  358 passed. New: here-now 13 (sender stop/ask, source walk), here route 5, way/add route 6,
  position-client 6, ways-client 2, state 2.
- Integration: `area.int`, `follow/store.int`, `delete.int`: 39 passed (1 new).
- e2e, after the merge, port 3241: `E2E_NET2=1 … net2-position net2-account net2-ways-request
  net2-delete`: 120 passed, 12 skipped (desktop-only tests on phone), 4 failed, all in net2-delete
  (the bn preview digits above); after the one-line fix `net2-delete` alone: 24 passed.
  `E2E_PORT=3241 … net2-off`: 12 passed. New: item 37 two-tab test × 4 (off, sign-out, delete, no
  BroadcastChannel; failed on the old code: 2 POSTs, passes: 1), /me block × 8, extra checks in the
  position sheet and /me tests (items 38, 40, 41).
- First load of `/`: no new import in it. `here-stop.ts` is imported only by /me's AccountPanel,
  PositionRow and the lazy DeleteAccountPanel and here-now chunks; the listener is only in
  here-now.ts. `state.ts` (in `/`) grew by the `resend` mark: a few dozen bytes; worth a look at the
  gate (169.51 of 170 KB).
- Screenshots 360×740 bn and en: scratch `net2/c15c/shots/` and `me-shots/`.

## Reviewer: try first
1. Two tabs of one member, map in one with "keep" on; turn it off (or sign out) in the other; watch
   the map tab's network: no further POST to `/api/auth/position`.
2. DevTools: delete `window.BroadcastChannel` before load, repeat: one `GET /api/auth/here`, no POST.
3. /me with two emails, keyboard only: remove one, cancel, add: where focus lands.

Tokens: about 1.0 M processed in all (an estimate: no meter in the session).

## Fix round (after review)

1. **Major, item 37, another device.** A BroadcastChannel reaches only tabs of one browser, so a
   second device kept posting its position for up to a minute after "keep" went off elsewhere. The
   sender now asks `GET /api/auth/here` (no position in it) just before every send, in every tab,
   channel or not; anything but `{ on: true }` (off, 401, 404, no answer) stops the sender and sends
   nothing. The earlier asks (no channel, hidden, asleep) stay. Unit tests: "asks nothing while no
   send is due, once before each send" (replaces "asks nothing between ordinary minutes"); "off on
   another device: no POST, stopped"; "the ask fails (offline, 401, 404): no POST, stopped"; the
   others' ask counts updated. e2e: two browser contexts of one member, "keep" off on one, the other
   moved 300 m with its minute passed: zero POSTs, one GET. It failed on the old sender (no GET; it
   would post), passes on the new one.
2. **"delete: the other tab" console errors.** Neither the page nor the test's navigation: the
   machine. Run with failed-request logging, `--repeat-each` 5, 8, then all four item-37 tests × 6
   on 4 workers (separate browsers). Delete runs that passed logged no failed request at all after
   the deletion. In the batch with failures, 33 of 35 failed requests (map tiles, the basemap, an
   RSC fetch, a chunk) fell within the same second in all four tests at once (switch, no-channel,
   sign-out, delete), as `net::ERR_NETWORK_CHANGED` (and `ERR_FAILED` on basemap tiles): Chromium's
   answer to a network change on the host, seen by every browser on this shared machine at once.
   No change to the page or the test; nothing allowed in the console check.
3. **Words.** en `position.whereNow.kept` ends "You can delete it any time on “My page”.", and the
   SPEC §5 row says the same; the unit test pins both titles.

Fix round checks: see the reply. Tokens for the fix round: about 0.35 M (estimate).

