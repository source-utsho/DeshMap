# 88 — Network step 2, card C12 part a: deleting an account, refused marks, the address

Card `docs/specs/network-2-sign-up/cards/12-delete-block.md`, part a as `cards/00-waves.md` cuts it
(everything of C12 with no screen). Branch `net2-c12a-delete-store`, cut from `net2-step`. Checks:
B19 and B20 at store and request level; the screen, `/me`, words and `e2e/net2-delete.spec.ts` are
part b.

## What was built

- `src/lib/auth/delete.ts`: `deleteAccount(accountId, db?)`, one transaction holding the table of
  PLAN §2 p row by row; for a blocked account its marks are first copied to `app.refused_mark`.
- `src/app/api/auth/account/delete/route.ts`: `POST /api/auth/account/delete`.
- `src/lib/auth/delete.int.test.ts`: 4 tests (deshmap_test).
- `e2e/net2-delete-request.spec.ts`: 5 tests at request level (run with `E2E_NET2=1`).

No migration, no change to `setBlocked`, `store.ts`, `ways.ts` or any file of C2/C3.

## Checks, and how known

- `pnpm vitest run --config vitest.int.config.ts src/lib/auth/delete.int.test.ts`: 4 passed (seen
  failing first against a stub that threw).
  - "holds the table of decision p row by row": an account with email, number and Facebook ways, a
    passkey, a stored position, a session on a device identity, an add-passkey ceremony, a follow
    and an `auto` follow, an approved photo set, a waiting report and a waiting open report with a
    position, a correction request and a push subscription on the device. After deletion: every
    cascade table has no row of it; both follows gone, somebody else's stays; the waiting two are
    withdrawn (the open report's position gone), the approved one stays approved and is still
    listed for a stranger with its photo; all three items, their media and the moderator's log row
    are on one new identity that no session holds, with no account id; correction request and push
    subscription untouched. Then a search of **every text, json and bytea column of every app
    table**: the account id, each mark, each locked detail and the locked position are found
    nowhere; the device identity only in `identity`, `correction_request`, `push_subscription`
    (positive control: before deletion the same search finds the account id in five tables).
  - "makes no identity row for an account that sent nothing, and a second delete finds nothing".
  - "blocked, deleted, refused again by each way": blocked through `setBlocked` (its waiting item
    rejected); `addWay` and `removeWay` answer `blocked`; deletion writes 3 refused rows whose
    columns are exactly way, mark, key_version, reason, created_at (key version 1, the moderator's
    reason); the locked details are found nowhere, each mark only in `refused_mark.mark`; the
    device stays blocked; then each way sealed afresh (new locked bytes, same mark) is refused by
    `createAccountByWay` and by `addWay` on another account.
  - "keeps one refused row each": a mark refused earlier is left as it was (`on conflict do nothing`).
- `E2E_NET2=1 E2E_PORT=3247 pnpm test:e2e e2e/net2-delete-request.spec.ts`: 10 passed (5 × phone,
  desktop): deletes and signs out (200 `{ok:true}`, `dm_session` cleared, rows gone, then 401, and
  the old cookie put back is 401); only the signed-in account (a body naming another account is
  400, the other account stays); 403 for no origin, another origin, `cross-site`, `same-site` with
  another origin; 401 signed out; 400 for `{}`, `confirm: false`, `confirm: 'yes'`, a body not
  JSON; 405 for GET; a blocked account deleted leaves its mark in `refused_mark`. Each test sends a
  made-up `x-real-ip` and `x-forwarded-for` from 198.51.100.0/24 (the fixtures' `x-real-ip` wins
  over `x-forwarded-for` in `clientIp`, so both are set) and removes its own accounts and refused
  marks with `cleanSignup`. Afterwards no `e2e block` refused row is left in the live `app`.
- `E2E_PORT=3247 pnpm test:e2e e2e/net2-off.spec.ts` (switch off): 12 passed; the address is 404.
- `pnpm typecheck` clean; `eslint` on the four files clean.

## What part b (and other cards) can call

- `POST /api/auth/account/delete`, from the page (`fetch` with `content-type: application/json`;
  the browser adds `Origin`/`Sec-Fetch-Site`), body exactly `{ "confirm": true }`. Answers:
  `200 { ok: true }` (the session row is gone and the cookies `dm_session` and `dm_id` are
  cleared by `endSession`); `401 signed_out`; `400` (body not `{confirm:true}`); `403` (not
  DeshMap's own page; `not_own_page` or `forbidden`); `429 rate_limited` (`LIMITS.authIp`, 40 in
  10 min per address, the existing rule); `404` with the switch off. After 200 the screen must
  **clear the browser's follow list** (PLAN §2 p) and show the signed-out state.
- `deleteAccount(accountId, db?)` from `@/lib/auth/delete` →
  `{ ok: true, withdrawn, refused, detachedTo: string | null } | { ok: false, reason: 'not_found' }`.
- `DeleteAccount` (the type). The copy to `refused_mark` is internal to `deleteAccount`.
- "Join again: refused after the proof" (part b's e2e): the refusal itself is C1's
  `createAccountByWay` / `addWay` answering `refused` (`isRefusedMark`); C4's `join/finish` maps it
  to words. To make a blocked test account: `setBlocked` reaches an account only through its
  contributions (Risk 12), so a spec can set `blocked_at`/`block_reason` on its own `e2eAccount`
  row, as `net2-delete-request` does; `cleanSignup({ details })` removes the refused marks.

## Decisions (where I went past or beside the plan)

1. **The address asks for `{ confirm: true }`.** PLAN §4 says only "deleteAccount, then
   endSession". A fixed body keeps a stray same-origin POST (an old form, a mistaken call) from
   deleting an account; the screen's one confirmation sends it. The body is `.strict()`, so it can
   never name an account.
2. **Own page twice over:** `guardWrite` (same origin + `LIMITS.authIp`), then `isOwnPageRequest`.
3. **Codes in flight are deleted.** `app.login_code` rows keyed by the account's marks go too (not
   in table p): otherwise a row of an app table would still hold its marks for a few minutes.
4. **Log rows of the account's items are moved even when they name only the device** (a photo
   taken down, an item rejected by a block log the device identity and no account). Else they
   would tie an approved item to the device, which B19 says must not be. `block`/`unblock` rows
   of the device are about the device and stay.
5. **A new identity only when there is something to move** (items or log rows). An account that
   sent nothing leaves no row behind (so e2e accounts leave none in the live `app`).
6. **What stays on the device:** its `app.identity` row and its block (deleting must not undo a
   block of the device), correction requests, push subscriptions, push log, follows made while
   signed out, and uploads never sent (purged after a day by `filesToPurge`, as today).
7. **`refused_mark`:** `key_version` is the first byte of the way's locked form (the key that
   sealed mark and lock together); `reason` is the moderator's block reason, cut to 500.
8. `contribution.account_id` is emptied in the same statement that moves the identity; the
   foreign key would do it anyway at the account's delete.
9. Not found inside the route (deleted a moment ago in another tab) is answered as done.

## Not done

- Part b: `DeleteAccount.tsx`, `/me`, `join` words, `e2e/net2-delete.spec.ts`.
- PLAN §9's token row (PLAN is not in the Touch list).
- With the switch off, a GET to the address answers 405 (Next's default for a missing method),
  not 404; `net2-off` checks only POST, as PLAN §4 lists it. Say if it must be 404 too.

## What the reviewer should try first

- The `holders` search in `delete.int.test.ts` (every app table, every text/json/bytea column):
  add a row anywhere that keeps the account id or a mark and see it fail.
- A blocked account with items: the `reject` log rows written by `setBlocked` end on the new
  identity, the device stays blocked, the marks are refused.

## Tokens

Roughly 120k for this part (builder).
