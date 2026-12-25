# net2 C16: fixes from the whole-step review

Card: `docs/specs/network-2-sign-up/cards/16-whole-step-review.md`. Branch `net2-c16-whole-review-fixes`
(from `net2-step`, merged with `origin/net2-step` before the last push). Migration 162 was given;
no other migration was needed or written.

## A1. A way says what proved it (review M1): built

- `src/lib/auth/proved.ts` (new, pure, unit-tested in `proved.test.ts`): `REAL_CODE_SENDERS`
  (`postmark`, `alphasms`), `isRealCodeSender`, `provedWeakly(way, provedBy)` (an email or number
  proved by `screen`, `file` or null; never a Facebook way, null or not, since Facebook proved
  it), `takesBack(way, rowProvedBy, by)`, `maySignInByProof`, `provedBy(value)` (the proof's `t`).
- **The transport is the one that carried the code, for sure:** `codeHash(mark, code, keys, transport)`
  now binds the sender (`mark:transport:code`). `checkCode` uses `transportOf(way)` at the check and
  returns `{ ok: true, sealed, transport }`. A code `screen` showed does not check out after the
  server was switched to `alphasms` (it answers `wrong_code`). Without this, a code shown just
  before a switch and typed after it would have counted as real. A way with no transport named any
  more answers `not_set_up` and counts no try. Cost: codes alive at the restart that ships this
  (at most ten minutes' worth) answer as wrong once.
- `dm_join` carries `t` (what proved it). A proof without `t` (signed before this change) reads as
  `provedBy: 'screen'`. A `t` that is not a lower-case word makes the proof unreadable. Lifetime,
  purpose, signature and what it binds are unchanged. `setJoinProof` now needs `provedBy`.
- Ways are written with `proved_by` by `join/finish` (from the proof), `way/add` (the checked
  transport) and Facebook's callback (`facebook`, for both the join proof and "add").
- **What happens to the earlier account** (`takeBackWay` in `ways.ts`, one transaction, the follow
  advisory lock then the account row, as `area.ts` takes them):
  - The way row is deleted.
  - Every `app.session` of that account is deleted: whoever claimed it is signed out everywhere.
  - If no way and no passkey is left, `setHere(off)` runs: the stored position, `here_on`, the
    "here now" place and its `auto` follow are deleted.
  - The account row, its name, its area, its other follows and its contributions stay. The card asked
    only for position and "keep", and I did not delete more without being asked.
  - A blocked account is taken from the same way.
  - The log gets one line, `console.info('[auth] way taken back: …')`: the kind of way, the old and the
    new sender, the account id, the number of sessions ended and whether it was emptied. No address,
    no mark (a test checks this).
- `code/check` now calls `settleProof(way, mark, transport)`: `refused`, `member` or `new`. A real
  code for a claimed way takes it back and answers `new` → `setJoinProof` → `next: 'name'`, by the
  same code path as for an address nobody holds. A test checks that the two outcomes are equal.
  Timing: the take-back adds a few statements in the database. Both answers stay in the same class
  (database round trips, then the cookie). Nobody is told an earlier claim existed.
- `way/add`: `takeBackWay(…, { keepAccount: me })` runs first, outside the member's lock. Then
  `addWay(me, { …sealed, provedBy })`:
  - The member's own claimed way with a real code is **upgraded in place** and returns
    `{ ok: true, wayId }` (status 201).
  - A second code by `screen` still gets `already_added`, and `proved_by` is unchanged.
- `join/finish`: a real proof first runs `takeBackWay`. A further guard, not asked for: on
  `way_taken`, a proof that was only a claim does **not** sign in to a way that was really proved
  (`maySignInByProof` → 409 `try_again`, and the proof is cleared). Otherwise a screen proof made
  before a sender switch (15 minutes) could still sign in to the real holder's new account.
- Facebook sign-in never takes back and never upgrades a null Facebook row (Facebook proved it).
- Operator query and steps: `docs/SIGNUP.md` "Before the gate is lifted".
- Touched outside the card's list, with the reason:
  - `src/lib/legal/facts.test.ts`: its regex reads the `insert into app.account_way` column list.
  - `src/app/api/auth/ways/route.test.ts`: already failing on `net2-step` since C15d (the route reads
    `readJoinCookie` and answers `joining`). Mocked, and `joining: false` added, so `pnpm test` is green.
  - `src/lib/auth/last-way.int.test.ts`, `code.int.test.ts`: they check codes under a sender they
    were not sent by; they now pass the sender's own settings.

## A2. "Keep my area" must not show where a member is (review M4): built

- `followerCount`: `and not auto`.
- `worker/jobs/alerts.ts` `followers(app, now)` and the watch-target clean-up have two branches:
  - a device's own follows (`account_id is null`) go to that device, unchanged;
  - an account's follows go to the devices of a live `app.session` of that account
    (`expires_at > now`), joined via `session.identity_id`.
  The old branch, "every device that ever held a follow row of the account", is gone. That
  includes the first branch's account rows written under a device that has since signed out.
- **Automatic follows never produce a push or a digest** (`and not f.auto`): the safe choice. "Unless
  the member also follows it by hand" holds by itself: an account has one row per target
  (`follow_account_target`), and a follow by hand clears `auto` (`applyFollowOps byHand`, `setArea`),
  so that row then sends.
- The signed-out visitors' existing alert tests pass unchanged. New tests: a live-session device
  gets the firm's digest; a signed-out device and an expired-session device get nothing; the `auto`
  place sends to nobody; the targets are forgotten once the session ends.

## A3. A position can outlive its deletion (review m5): built

`receivePosition` 'area': `setArea` (a savepoint) and `storePosition` run in one `db.begin`, under the
lock `setArea` takes. A failed store now also undoes the area change (both or neither). Tests, both
orders:
- A client holds the store back at the insert. A delete pressed then waits and deletes it. Before the
  fix the delete finished early and the position stayed.
- A delete held on the row, then a position arriving: the position is kept after the delete.

## A4. Small: built

- `e2e/net2-join.spec.ts`: the history mark after the failed dialog's Close is checked with `expect.poll`.
- `deploy/deploy.sh`: inside the settings check, `[ -z "${DESHMAP_E2E+set}" ] || … exit 1` prints only
  the name. It refuses even when the setting is empty. Tried on a throwaway settings file (refused
  with it, passed without it). The live file has no such line (counted by name only).

## Part B: written

All nine items are in `docs/SIGNUP.md` "Before the gate is lifted", each with the review's reason.
The `proved_by`, code-hash, `dm_join` and `auto` notes are in "Data", "Marks" and "Codes".

## Exported names changed

- `codeHash`: new 4th argument `transport`.
- `CheckResult` ok: adds `transport`.
- `JoinProof.provedBy?`, new type `ReadProof`; `readJoinProof` and `readJoinCookie` return `ReadProof`;
  `setJoinProof(ReadProof)`.
- `accountByMark` returns `MarkHolder` (adds `provedBy`).
- New types: `ProvedDetail` (`SealedDetail & { provedBy? }`), the input of `addWay` and
  `createAccountByWay`; `ProofOutcome`.
- New functions: `settleProof`, `takeBackWay`.
- New module: `proved.ts`.
- `followers()` (internal) takes `now`.

## Tests

- typecheck, lint: clean.
- `pnpm test`: 152 files, 1748 tests.
- int `src/lib/auth src/lib/follow worker/jobs/alerts.int.test.ts`: 14 files, 151 tests. New:
  `proved-by.int.test.ts` (10), 2 in `position.int.test.ts`, 1 in `count.int.test.ts`, 2 in
  `alerts.int.test.ts`.
- unit: `proved.test.ts` (5), 3 in `join-proof.test.ts`, 1 in `code.test.ts`.
- e2e, `E2E_NET2=1 E2E_PORT=3244` (join, account, facebook, delete, position): 169 passed, 13
  skipped, 2 failed. On rerun both passed (8 of 8). One failure was a console
  `net::ERR_NETWORK_CHANGED` on the shared machine. The other was a timeout waiting for
  `join-area-skip` on desktop bn; the same journey passed on phone, in en, and on rerun.
- e2e `net2-off`: 12 passed (the first run had the same `ERR_NETWORK_CHANGED` once).
- The e2e helpers insert ways with `proved_by` null, which is right for `file`.

## Try first

- `proved-by.int.test.ts` "answers exactly as for an address nobody holds".
- `join/finish`'s new `maySignInByProof` refusal.
- That `followers()` still gives a signed-in device its account's hand follows.

Tokens: not measured by the harness. Estimate: about 0.2M of context at the end, a few million
processed in all.

## Fix round (after the review: no blocker, one major, five minors)

1. **Major, done.** `docs/SIGNUP.md` "Before the gate is lifted" has new operator steps, to be told
   to the owner together with the count:
   - Right after a real sender comes on, every preview member who wants to keep their account must,
     while still signed in, add the same address again on "My page". The upgrade in place keeps it.
   - Anyone who does not gets a new, empty account. The old one keeps its name, area, follows and
     contributions, and nobody can sign in to it (or only by its passkey, without that address).
2. **Done.** `settleProof` returns `{ kind: 'weaker' }` when a `screen`/`file` code finds a really
   proved way (`maySignInByProof`, as in `join/finish`). `code/check` answers it as `410 code_gone`.
   A route test compares it with a real gone code: same status, body and cookies, and no session.
   SIGNUP also says: never switch a way back to `screen` or `file` once a real sender has carried
   codes for it.
3. **Done.** `way/add` takes nothing back for a member at the cap of ways (counted before
   `takeBackWay`). Blocked was already refused before the code is looked at. Both are route-tested:
   the claimed way stays with its holder.
4. **Done.** New `src/lib/auth/routes.int.test.ts` calls the handlers on deshmap_test. The cookie
   jar is the test's own, the device identity is a test row, and the per-address limit is mocked out.
   It has 8 tests:
   - `code/check`: "nobody holds it" and "claimed" give identical status, body and set-cookie names
     (`dm_join`); a screen code for a real way equals a gone code; a screen code for a claimed way
     still signs in.
   - `join/finish`: a real proof takes back a way claimed meanwhile (201); a claimed proof finding a
     real way gets 409 `try_again`, the proof is deleted and no session is made.
   - `way/add`: at the cap and blocked, nothing is taken; allowed, the way is taken back and added.
5. **Done.** The count query leaves out Facebook rows (`way <> 'facebook'`) and adds a separate total
   of distinct accounts.
6. **Done.** Part B item 10: a blocked member whose way was only claimed in the preview gets a
   fresh, unblocked account when the address is really proved (accepted for now).

Changed exports: `ProofOutcome` gains `{ kind: 'weaker' }`. `proved-by.int.test.ts` now expects
`weaker` for a screen or file code on a real way.

Tests:
- typecheck and lint clean.
- `pnpm vitest run src/lib/auth src/app/api/auth`: 17 files, 186 tests.
- int `src/lib/auth`: 10 files, 134 tests (8 of them new, in `routes.int.test.ts`).
