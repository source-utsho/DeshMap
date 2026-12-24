# 88b — Network step 2, card C12 part b: the "Delete account" screen on /me

Card `docs/specs/network-2-sign-up/cards/12-delete-block.md`, part b. Branch
`net2-c12b-delete-screen`, cut from `net2-step`. Checks: B19 and B20 on the screen (the store and
the address are part a, handoff 88). No migration, no new dependency.

## Review points from part a, done first, tests first

1. **A follow at the same moment.** `deleteAccount` now takes `pg_advisory_xact_lock` on
   `follow:<accountId>` first (before the account row, so the two never wait on each other in the
   opposite order). The lock alone closes one order only: a follow that waits on the lock while the
   deletion runs would still write its row after the commit. So `applyFollowOps`
   (`src/lib/follow/store.ts`, not in the Touch list: needed for the fix) checks, after the lock,
   that the account still exists, and writes nothing if not. Test "a follow added at the same
   moment cannot outlive the account" (`delete.int.test.ts`): a transaction holds the lock and has
   written a follow; the deletion waits (still pending after 300 ms), then deletes that row; then a
   follow after the deletion writes nothing. Seen failing first. `store.int.test.ts` used a made-up
   account id with no `app.account` row; it now makes a real one (and removes it).
2. **Pending codes.** Test "deletes the codes on their way to its ways, and nobody else's": two
   `app.login_code` rows for the account's marks go, a third for another mark stays.
3. **`refused_mark.reason`** is now the fixed word `blocked`; the moderator's text is not copied
   (test checks the reason and that the moderator's text is in no `refused_mark` column).
4. **Said here:** after deletion the account's items sit on a new identity that no device holds,
   so "block this author" on one of them reaches nobody (C13 says the same in the console notes).

## What was built

- `src/components/join/DeleteAccount.tsx` (client, in /me's first load): the section at the foot
  of /me, only with the sign-up switch on and a member signed in: heading, one line, the button
  "অ্যাকাউন্ট মুছুন" / "Delete account". Its words are read on the server and passed as text.
  Signed out, the same place shows the line "Your account was deleted…" once, when /me opens with
  `#account-deleted` (the fragment is removed at once, so a reload says nothing).
- `src/components/join/DeleteAccountPanel.tsx`: its own chunk with both languages' `join` words,
  fetched on the tap (preloaded on pointer-down; `partOr` stand-in if the chunk fails). It replaces
  the button with: the title, SPEC §5's "Delete, what happens" as written, one line for what else
  goes (stored position, passkeys, signed out on every device, this device's follow list), then
  "This cannot be undone. Joining again later makes a new account." (blocked: "...the same
  number, email or Facebook still cannot be used to join again."). Buttons: "Keep my account"
  (primary, focused) and "Yes, delete it now" (outline, below it on a phone). Escape keeps the
  account; focus goes back to the "Delete account" button. No `confirm()`, no password.
- On 200: this device's follow list is cleared (`dm-follow-v1` set to the empty state), saved
  offline pages forgotten (as sign-out does), then /me is loaded afresh (not a client refresh) with
  `#account-deleted`: signed out, the line shown and focused.
- `src/components/join/delete-client.ts` (+ test): `deleteLineFor(code, afterBreak)`,
  `DELETED_HASH`, `deletedBack`.
- Words `join.delete.*` (bn, en). `src/app/me/page.tsx`: only the marked place at the foot.

## Every answer has a line; "nothing was deleted" only when known

- 401 `signed_out`, 403 (`not_own_page`/`forbidden`), 429, offline: "...nothing was deleted..." (the
  route answers all of these before `deleteAccount` runs).
- A connection that broke on the way: "...it is not known whether the account was deleted. Try
  again." A 401 after such a break: "You are signed out now: the account was most probably deleted
  when the connection broke." A 5xx or anything else: "Something did not work. Try again." (a 500
  could come after the commit, so it claims nothing). The page never shows "deleted" without a 200.

## Checks, and how known

All after `git merge origin/net2-step` (docs only came in; no conflicts).

- `pnpm vitest run --config vitest.int.config.ts src/lib/auth/delete.int.test.ts
  src/lib/follow/store.int.test.ts`: 14 passed (delete 6 with the 2 new, follow store 8). The follow-lock and reason tests failed before the change.
- `pnpm vitest run src/components/join src/components/contrib src/lib/auth src/lib/i18n`: 251
  passed (21 files), with `delete-client.test.ts` (9: every answer has a line in both languages;
  "nothing was deleted" only for the refusals before deleting, never for a break or a 500; the
  button's words and SPEC §5's sentence exactly).
- `E2E_NET2=1 E2E_PORT=3244 … e2e/net2-delete.spec.ts e2e/net2-account.spec.ts`: 48 passed
  (delete 16, account 32). `net2-delete` (8 tests × phone, desktop): join on /me by the preview code as a made-up
  person, give the account an area and a follow (server and device), delete: the panel's code is a
  new script fetched on the tap; signed out on /me with the line; device follow list empty; no
  account for the number; a reload shows no line; the same number joins again, is asked for a name
  (a new account), with a new id, no area, no follows, no old name on the page. Blocked: may delete,
  the panel says joining again is refused; the number's mark is in `refused_mark`; joining again by
  that number is refused after the right code ("This address cannot be used on DeshMap."), no
  account made. Escape and "Keep my account": no request sent, the account is untouched, focus back
  on the button. Refusals: 403, 429, 500 (answered in the browser), a broken connection, then a 401
  after it, offline, and a real 401 (session row of its own account removed): each its line, the
  account still there. 44 px and no sideways scroll at 360×740 for the closed section, the panel,
  every line and the done line.
- `E2E_PORT=3244 … e2e/net2-off.spec.ts` (switch off): 12 passed. The section is rendered only
  under `netSignup()`; `net2-off` does not look for it by name.
- Afterwards no `e2e first|second` account is left in the live `app`; the dev server on 3244 is
  stopped.
- `pnpm typecheck`, `pnpm lint`: clean.
- Screenshots of every state, phone 360×740 and desktop, bn and en, looked at:
  closed, ask, ask (blocked), done, join again refused, each refusal line.

## Not done / differently

- No production build (the orchestrator measures). /me's first load gains only the stub
  (`DeleteAccount.tsx` + `delete-client.ts`; lucide icons already in /me); the panel and its words
  are a separate chunk, which the e2e checks by seeing a new script on the tap. `/` is untouched.
- The done line is shown on /me (the foot, scrolled into view and focused), not on `/`: `/` is at
  169.36 of 170 KB, and /me reloaded signed out is the plain place for it.
- PLAN §9's token row not written (PLAN is not in the Touch list).

## What the reviewer should try first

- On a phone at 360 px, bn: open /me, "অ্যাকাউন্ট মুছুন", double-tap fast: the second tap lands on
  the title, not on the delete button. Then Escape, then delete for real.
- DevTools offline after opening the panel; then block the request (network failure) and retry.
- The follow race: `delete.int.test.ts`, "a follow added at the same moment".

## Fix round (after review)

Each point: test written, seen failing, then passing.

1. **"Nothing was deleted" after an unclear try.** `leftUnclear(code)` (new, `delete-client.ts`):
   every answer but the five refusals given before `deleteAccount` runs (401, 403 both kinds, 429,
   offline). The panel marks the try as broken on any such answer, so a 5xx counts as well as a
   broken connection (a 500 may come after the commit too). Then `deleteLineFor(code, true)` gives
   offline, 429 and 403 the new line `join.delete.error.unknown` ("It is not known whether the
   account was deleted… When you are connected, reload the page to see: if you are still signed in,
   it was not deleted."), and 401 the reworded `signed_out.after` (no longer names the connection,
   since a 500 can lead to it). Unit tests: every (answer × afterBreak) pair, and no after-break line
   says "nothing was deleted" in either language. e2e: offline before any break still says nothing
   was deleted; then in a fresh panel the request is aborted, then offline, 429 and 403 each give
   the not-known line, then 401 the "most probably deleted" line.
2. **Device block vs account block.** `/me` passes `Boolean(member?.blocked)` to the delete section
   only; the combined `blocked` value is left as it was for everything else. `join.delete.final.blocked`
   (bn, en) now says only that the same number, email or Facebook cannot be used to join again.
   e2e: a made-up member with a blocked device identity of the test's own (`app.identity` row,
   signed `dm_id` cookie, removed after) sees the device's block line on /me, and the panel says
   `delete.final`, not `delete.final.blocked`. Unit test for the new wording.
3. **A crafted `/me#account-deleted`.** The panel sets a one-time `sessionStorage` flag
   (`dm-account-deleted`) just before the reload; the stub reads and removes it
   (`takeJustDeleted`, try/catch) and shows `doneLineFor(hash, flag)`: the plain line with the flag,
   nothing without it, and, with storage unavailable, `join.delete.done.maybe` ("If you had an
   account here, it has been deleted." / bn the same). Unit tests for the flag and the choice;
   e2e: a visitor opening the crafted address sees no "deleted" line; the real deletion still shows
   `delete.done`.
4. **Focus after a failed try.** The panel is `role="group"` with `aria-labelledby` on its title
   (e2e finds it by role and name). The error line has `tabIndex={-1}` and gets the focus whenever a
   new line is shown (the pressed button was disabled while busy, which dropped focus to the body).
   Every refusal step in the e2e checks that the line has the focus.

Touched: `delete-client.ts` (+ test), `DeleteAccount.tsx`, `DeleteAccountPanel.tsx`, the `delete.*`
lines of `join.ts` (bn, en; new keys `delete.error.unknown`, `delete.done.maybe`), and in
`src/app/me/page.tsx` only the `<DeleteAccount>` props.

Checks (after `git merge origin/net2-step`): `pnpm typecheck`, `pnpm lint` clean; `pnpm vitest run
src/components/join src/lib/i18n` 121 passed (9 files; `delete-client.test.ts` 28);
`E2E_NET2=1 E2E_PORT=3244 … e2e/net2-delete.spec.ts` 24 passed (12 × phone, desktop);
`E2E_PORT=3244 … e2e/net2-off.spec.ts` 12 passed. No `e2e first|second` account and no test
identity left in `app`; the server on 3244 is stopped.

## Tokens

Roughly 190k for this part (builder).
