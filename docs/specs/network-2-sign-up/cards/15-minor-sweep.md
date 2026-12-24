# C15 — minor sweep before the gates

Step: network step 2 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). Runs last, after every other card is
merged and before the whole-step gates. One builder, one reviewer.

**Goal.** Fix the minor findings of the reviews that no later card picked up. Each is small; each gets
a test first. Nothing here changes an exported name.

Findings already given to a later card are not repeated here (C3's are in card 06, C12a's in cards 12
and 13, C2's had their own fix round).

## List (added to as reviews come in)

### From the review of C5 (Alpha SMS sender)

1. `src/lib/auth/send/alphasms.ts` about line 84: when the 8-second limit hits while the body is being
   read, the answer is `failed: bad_answer`, not `timeout`. Make an abort during the body read answer
   `timeout`. Test: a fake `fetch` whose body never ends.
2. `alphaBalance()` sends a POST; the provider's page shows only a GET with the key in the address.
   Leave the code, and make sure nothing shows "the account is broken" from this call alone: the
   console must say "balance not known" when the call fails for any reason but `not_authorised`.
   (Confirm the POST with the real account when the owner has one.)

## From the review of C8 part a (25 December 2026)

3. `src/lib/auth/position.ts`, `receivePosition`: the area is set in one transaction and the position
   stored in the next. If the store fails the area has changed and no position is kept: harmless (it
   fails toward keeping less). Say so in one comment line there; no code change.
4. Gate note, not code: the Privacy line names the "Where I am now" button, which exists only once
   C8 part b is merged. The sign-up switch never goes on in a build without part b.

## From the review of C13 (25 December 2026)

5. `senderTroubles()` in `src/lib/auth/counts.ts` returns nothing, so the console's "sender trouble"
   line never shows. Before a real sender is switched on: when the text sender is `alphasms`, the
   console calls `alphaBalance()` (short timeout, never blocking the page) and says "balance low",
   "not authorised" or "balance not known". Keep it out of the page's first paint if it is slow.

## From the review of the C4 fix round (25 December 2026)

6. `src/lib/auth/send/postmark.ts` logs nothing when a send's outcome is not known, so an email
   provider that always times out is invisible. One log line, as `alphasms.ts` has (no address in it).
   The console's "sender trouble" line (item 5) should also count sends whose outcome was not known.
7. `src/lib/auth/send/alphasms.ts`: an answer of 200 with `error: 0` and no `request_id` is treated as
   failed and undone, although the text may have gone. Treat it as "outcome not known" (kept and
   counted), with a test.
