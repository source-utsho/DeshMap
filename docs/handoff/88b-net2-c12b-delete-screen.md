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

## Tokens

Roughly 190k for this part (builder).
