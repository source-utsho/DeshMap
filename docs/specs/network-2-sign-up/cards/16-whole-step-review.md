# C16 — fixes from the whole-step review

Step: network step 2 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). After every other card; before the
gates. One builder, one reviewer. The whole-step security and privacy review (25 December 2026) found
no blocker for the private preview and four majors for before the preview gate is lifted. This card
builds what must be in place before the first account is made in the preview; the rest is written
down in part B for its own card later.

Tests first for every item: written, seen to fail, then made to pass.

## Part A — built now

### A1. A way says what proved it (review M1)

Inside the private preview the `screen` sender shows the code on the screen, so a person with the
preview key can join with a number or address that is not theirs. Today the row does not say so,
and after launch the real holder would sign in with a real code and land in that person's account.

- Migration `162_way_proved_by.sql` (written and applied by the orchestrator; do not edit it):
  `app.account_way.proved_by`, the sender's transport (`screen`, `file`, `postmark`, `alphasms`) or
  `facebook`.
- Every place that makes a way writes it: the join (`join/finish`), `way/add`, Facebook's return.
  The transport is the one that really carried the code that was checked (`transportOf` at the time
  of the check; carry it in the `dm_join` proof so `join/finish` does not guess).
- When a code carried by a REAL sender (`postmark`, `alphasms`) is checked right for a mark whose
  way row says `screen`, `file` or null: in one transaction, under the account lock, that way row
  is deleted, every session of the account that held it is ended, and its stored position and
  "keep" are deleted if the account is left with no way and no passkey (an account nobody can sign
  in to keeps nothing private). The person who proved the address then goes on as a NEW person
  (name step). Nothing tells them an earlier claim existed. The audit log gets one line with no
  address and no mark.
- A way proved by `screen` or `file` is never treated as proved by anything else later: a second
  right code by `screen` leaves `proved_by` as it is; a right code by a real sender for the SAME
  account's own screen-proved way (signed in, on `/me` → add the same address again) upgrades the
  row to the real transport instead of refusing with "already added".
- `docs/SIGNUP.md` operator steps: before the preview gate is lifted, list the ways with
  `proved_by` in (`screen`, `file`) or null (a read-only query, given there) and tell the owner how
  many accounts hang on them; they fall away one by one as real holders prove their addresses.
- Integration tests for each bullet, with the fake senders; an e2e is not needed.

### A2. "Keep my area" must not show where a member is (review M4)

- `src/lib/follow/count.ts` `followerCount` does not count automatic follows (`and not auto`): a
  page's follower number must not move as a member moves. Test: an automatic follow leaves the
  count as it was; a follow by hand raises it.
- `worker/jobs/alerts.ts` `followers()` and the watch-target clean-up: an account's follows go only
  to devices that hold a live session of that account now, never to a device that once did (a
  signed-out, sold or shared phone must not get digests for the member's present upazila). An
  automatic follow never produces a push or a digest at all unless the member also follows the
  place by hand (say in the handoff which you chose and why; the safe choice is: never). Tests in
  the worker's own test file.

### A3. A position can outlive its deletion (review m5)

- `src/lib/auth/position.ts` (about lines 147–151): "Where I am now" stores the position outside
  the account lock, so "Delete it" pressed at the same moment can leave a position stored. Store it
  in the same transaction and under the same lock as the area change, as the "here" path does.
  Integration test with the two at the same moment, both orders.

### A4. Small

- `e2e/net2-join.spec.ts`, the Close-by-button check of the failed dialog: poll for the history
  mark to be gone instead of reading it at once.
- `scripts/` or `deploy/`: the deploy refuses to go on when the live settings carry `DESHMAP_E2E`
  (read how `deploy/deploy.sh` reads the settings; a one-line check that prints the setting's name,
  never its value).

## Part B — written down, built in a later card before the public opening or before real senders

Recorded in `docs/SIGNUP.md` "Before the gate is lifted" by this card's builder, each with the
review's reason in one line:

1. (M2) An outsider can lock a person out of code sign-in by spending their per-address limit and by
   spoiling each code with wrong guesses. Bind a code to the browser that asked for it (a random
   cookie, its hash on the code row; a check from another browser answers like a wrong code and
   touches nothing), and key most of the send allowance by address plus browser.
2. (M3) Per-network-address limits are cheap to pass with IPv6 (limits are per /64). Also limit per
   /56 and /48, cap wrong tries per address per day across codes, and put a challenge on
   `code/send` before a real sender is switched on.
3. (M1, rest) "Sign out everywhere" on `/me`; removing a way ends the sessions made by it.
4. (m1) The join proof is one-use and tied to the device identity.
5. (m2) `__Host-` cookie names for the session, the join proof and the Facebook flow (signs every
   member out once).
6. (m3) The lock binds a value to its row (mark or account id), not only to its kind, before
   anything is ever built that unlocks one.
7. (m4) A mobile number handed on by the operator to a new person brings them into the old
   account: say so in Privacy and offer item 3.
8. A blocked member can sign in by a code but not by Facebook: make them agree.
9. Cloudflare's cache rules were not checked by the review: check that nothing under `/me`, `/`
   for a member, or `/api/auth/` is ever cached at the edge.

**Yours:** branch `net2-c16-whole-review-fixes` (from `net2-step`) · worktree `.claude/worktrees/net2-c16` · port 3244 · scratch `/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/net2/c16` · handoff `docs/handoff/92-net2-c16-whole-review-fixes.md`.
