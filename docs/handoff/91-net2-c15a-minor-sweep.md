# 91 — Network step 2, card C15 part a: minor sweep (server and console)

Card `docs/specs/network-2-sign-up/cards/15-minor-sweep.md`, items 1–7. Branch
`net2-c15a-minor-sweep`, from `net2-step`, merged with `origin/net2-step` before the last push. No
migration, no screen for the public, no exported name changed (names added only). Fakes only: no
call reached Alpha SMS or Postmark.

## Per item

1. **Abort while the body is read = `timeout` (not known).** Already done by the C4 fix round
   (`post()` checks `signal.aborted` after `json()`); pinned by the existing test "an answer whose
   body does not come within 8 seconds is not known either". A second test pins the same for
   `alphaBalance` with its new `timeoutMs` (2 s).
2. **No "broken account" from the balance call.** `balanceTrouble()` in `counts.ts` reads every
   failure but `not_authorised` (417, 400, bad answer, non-2xx, no network, a throw, no key, the
   2 s limit) as `balance_not_known`. Test: `counts.test.ts` "balanceTrouble". The POST is still
   unconfirmed against a real account (handoff 81, decision 4).
3. **`receivePosition`**: one comment line above the second `storePosition` (the `area` path; the
   `here` path is already one transaction since C9a, so the sentence is about the `area` path only,
   where it is still true).
4. **Gate note:** the Privacy line names "Where I am now", which exists only with C8 part b. The
   sign-up switch must not go on in a build without C8b. Nothing built.
5. **Sender trouble on the console card.**
   - When `DESHMAP_SMS_TRANSPORT=alphasms`: `alphaBalance({ timeoutMs: 2000 })`. It is asked before the
     counts' queries and awaited after them, and at most once a minute per process (the promise is
     cached, so parallel page loads share one ask). It is never made for another sender and never
     rejects. Lines: `balance_low` (with the balance and the threshold in taka), `not_authorised`,
     `balance_not_known`. A failed ask writes one line, `[alphasms] balance not known: <reason>`.
     That line holds no key.
   - **Threshold: `LOW_BALANCE_TAKA = 200`** (about 500 texts at 0.40 taka). The owner may change
     it; it is a named constant in `src/lib/auth/counts.ts`.
   - **Sends not known today, by way and sender**, shown when above zero. **Kept without a
     migration in `app.rate_limit`**, bucket `code:not_known`, key `<way>:<transport>`, written by
     `requestCode` on `not_known` and read by the new `notKnownToday()` (`code.ts`) through the new
     `hitsNow()` (`rate-limit.ts`).
     - Those windows start at UTC midnight, so the instant is moved +6 h, which makes one window
       one Dhaka day. Dhaka is UTC+6 with no summer time since 2009. The worker's
       `pruneRateLimits()` drops a window 6 h after its Dhaka day ends.
     - `app.send_count` was not used: its one number is the daily stop's count.
     - A failure to count logs `[code] not-known count not kept` and does not change the answer.
     - Bucket listed in `docs/ARCHITECTURE.md`.
   - Words `admin.signup.trouble.{balanceLow,notAuthorised,balanceNotKnown,notKnown}` in `bn` and
     `en`. The old `admin.signup.trouble` (which showed a raw reason word) is gone.
   - `SenderTrouble` is now a union by `reason`. `CountsContext` takes `fetch`. Each notice `<li>`
     carries `data-reason`.
6. **Postmark** logs `[postmark] send not_known: timeout` for both not-known paths (no answer; a 200
   whose body did not come). The line holds no address, code or token (test).
7. **Alpha SMS 200 with `error: 0` and no `request_id`** is now `{ why: 'not_known', reason:
   'bad_answer' }`, logged `[alphasms] send not_known: bad_answer`. So the code is kept and counted
   (unit test, plus `code.int.test.ts` against deshmap_test: kept, `send_count` 1, not-known 1, next
   day 0).

## Checks

- `pnpm typecheck`, `pnpm lint`: clean after the merge.
- `pnpm vitest run src/lib/auth src/components/admin src/app/api/auth`: 15 files, 164 passed.
- Int (test database): `counts.int.test.ts` + `code.int.test.ts`: 39 passed.
- `E2E_NET2=1 E2E_PORT=3245 … e2e/net2-console-legal.spec.ts`: 8 passed (preview sender, so no
  trouble line).
- Which tests were seen failing first:
  - The unit tests (senders, `balanceTrouble`, the card view) failed before the code.
  - The int tests were written before the code but first run after it.
- No test writes `app.send_count` in the live database. The int tests delete only `code:not_known`
  windows more than two days old, in deshmap_test.

## Reviewer, try first

- `balanceTrouble` with a hanging fetch: does the card wait at most 2 s?
- Is the +6 h shift on `code:not_known` sound next to `send_count`'s `at time zone 'Asia/Dhaka'`?
