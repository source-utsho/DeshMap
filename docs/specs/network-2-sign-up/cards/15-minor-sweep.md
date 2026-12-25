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

## Part b — the join sheet, from the review of C6 (25 December 2026)

No blocker, no major. Built after wave 5, when no other card is in `src/components/join/`. Tests first.

8. `e2e/net2-join.spec.ts` `fits()` (lines 61, 103): wait for the sheet's rise animation to end
   before measuring (a button read 43.99997 px mid-animation on desktop). No tolerance on the
   44 px rule itself.
9. `join-client.ts` `lineFor`: only `refused` gets `join.refused`; `forbidden` and `not_own_page`
   (a cross-site 403) get the plain try-again line. Check what `login/verify` really answers for
   an unknown passkey and a cancelled prompt, and map those to `join.passkey.unknown` and to
   silence; a test per answer.
10. (C10 part b reports this done: the unconditional branch is gone. Check it and add the test if
    it is missing.) `JoinSheet.tsx` `#join=done`: say "you are signed in" only when `GET /api/auth/ways` answers
    `signedIn`; otherwise open the ways step. A crafted link must not make the screen say
    something false.
11. The preview sender: a person who goes back and sends again inside the 60 seconds sees "wait"
    and no code. Keep the shown code of the running wait for that address in the sheet's state
    (memory only, never storage) and show it again.
12. `parts.tsx` `ErrorLine`: keep the alert's element laid out when empty (no `display: none`),
    so a screen reader announces the line when it appears.
13. `CodeStep.tsx`: stop the WebOTP wait when the person types a digit by hand; start it again
    after a wrong code and after a resend.
14. Words, `bn` and `en`:
    - `send.limited` must not say "today": "এই ঠিকানায় অনেকবার কোড পাঠানো হয়েছে। {time} পরে আবার
      চেষ্টা করুন।" / "Too many codes were sent to this address. Try again in {time}."
    - `name.no.proof`: "সময় শেষ হয়ে গেছে। আবার প্রথম থেকে শুরু করুন।" / "This took too long. Please
      start again."
    - `refused`: "এই নম্বর বা ইমেইল দিয়ে DeshMap ব্যবহার করা যাবে না।" / the same meaning in English.
    - The preview code is drawn in the page's digits (`toDigits`), like the number beside it.
    - (C10 part b reports this done for Facebook: `join.under.no.facebook`,
      `join.promise.no.facebook`.) The `under` and `promise` lines name only the ways that are really set up on this server
      (no "Facebook" while there is no Facebook app), built from `GET /api/auth/ways`.
15. A failed load of the sheet's chunk: one line and a way to try again (today the shared
    stand-in shows a toast and closes); an e2e that aborts the chunk by its real name.

From the review of part a (no blocker, no major):

16. `SignupCounts.tsx` line 30: the not-known count goes through `formatCount` like the other
    numbers on the card (Bangla digits in Bangla).
17. `alphasms.ts` `alphaBalance`: a balance given as a JSON number below zero is "not known",
    like the same value given as a string.
18. `alphaBalance` asks by POST with the key in the form body; the provider's page documents GET
    with the key in the query. Keep POST (the key stays out of every URL) and, when POST is
    answered with anything but a balance or "not authorised", ask once by the documented GET;
    a test that no log line and no error text ever carries the key or the URL. To confirm against
    the real account when the owner supplies the key.

## Part b — the area step and passkey offer, from the review of C7 (25 December 2026)

19. Words (bn): `join` `area.signed.out` → "আপনি এখন ঢোকা নেই। আবার ঢুকে এলাকা বেছে নিন।";
    `offer.area.full` → "অনুসরণের তালিকা পূর্ণ, তাই এটি অনুসরণ করা হয়নি।" (English to match).
20. `JoinSheet.tsx` `chooseArea`/`afterArea`: after a 401 `signed_out` on the area step, "Not now"
    must not go on to the passkey offer. Close the sheet with the signed-out line (or go back to
    the ways step).
21. `AreaStep.tsx`: Enter in the search box chooses the first result only when the list on screen
    answers the text now in the box (not while a newer request is running).
22. When the server followed the place but the device list is full (`followItem` answers `full`),
    the passkey offer must not say "you now follow it" before the device list agrees: say the
    `offer.area.full` line, or bring the device list up to date first.
23. A sign-in made on `/following` itself, with nothing pending on the device, shows the account's
    list at once (one reconcile after sign-in), not on the next visit.
24. e2e for the area step: 403 `blocked`, 401 `signed_out`, 429, a network failure,
    `followed:false`, a tampered `deshmap.lastPlace` (an id that is no place, a record id, script
    text, a very long string), and X, Escape, the back button and the backdrop on the area step
    and on the passkey offer (signed in, same screen, no stray history entry). One 360×740 shot
    with eight results in the list.

## Part c — the Facebook button, from the review of C10 part b (25 December 2026)

No blocker, no major.

25. Words: `join` `facebook.taken` → bn "এই Facebook দিয়ে আগে থেকেই আরেকটি অ্যাকাউন্ট আছে। সেই
    অ্যাকাউন্টে ঢুকুন।" / en "This Facebook is already used by another account. Sign in to that
    one."; `facebook.too.many` bn → "এই অ্যাকাউন্টে আর নতুন ঢোকার উপায় যোগ করা যাবে না। আগে একটি
    সরিয়ে দিন।" (English to match).
26. `JoinReturn.tsx`: on a signed-in screen every `#join=` value is removed from the address bar,
    not only `done`.
27. A crafted `#join=name` with no proof behind it (signed out): the sheet opens on the ways step,
    not on a name form that cannot work (ask `GET /api/auth/ways`, or let the first refusal send
    the person back with the "start again" line).
28. Tests: a real email-code `dm_join` proof cookie survives a Facebook return with a wrong state
    (request spec) and `readFlow` returns null for a proof cookie (unit); a double click on the
    Facebook button starts once.
29. `facebook.ts`: under `DESHMAP_E2E=1` the test addresses are honoured only for a loopback host.

## Part c — the ways on `/me`, from the review of C11 part b (25 December 2026)

No blocker, no major.

30. `WaysPanel.tsx`: focus after remove (the list heading or the next row), after an add (the new
    row or the heading) and after cancel (the button that opened it); today it falls to the body.
31. Two ways with the same shortened form cannot be told apart: each remove button's `aria-label`
    and the confirmation question name the shortened value and the date added; the row being
    confirmed is marked.
32. `LIMITS.wayAccount` counts only adds that got past the code and removes, not wrong codes (wrong
    codes are capped per code already), so failed tries never stop a member removing a way.
33. Signed out on `/me#join=…`: the fragment is removed (the join sheet's own return reader may say
    the line).
34. `AccountPanel.tsx`: `WaysPanel` loads as its own chunk only for a member with the switch on.
35. Words (bn): `contrib` `me.way.remove.facebook` "DeshMap এর" → "DeshMap-এর".
36. e2e: the `/me` RSC payload (not only the HTML) holds no full address or number; `/me` for a
    member answers `Cache-Control` with `no-store` and no `s-maxage` on a production build.

## Part c — the position screens, from the review of C8b, C9b and C11c (25 December 2026)

No blocker, no major. Items 37 and 38 touch the position rule and are done FIRST, tests first; the
sign-up switch does not go on without them.

37. `src/components/join/here-now.ts`: a tab left open keeps reading the phone each minute after
    "keep" was turned off in another tab, after sign-out, or after the account was deleted, and
    posts one more exact position before the server's refusal stops it (the server stores nothing).
    The rule allows no such send. Stop the sender in every tab at once when "keep" is turned off,
    on sign-out and on account deletion (a `BroadcastChannel` message that carries no position;
    never browser storage), AND, where `BroadcastChannel` is missing or the tab was asleep, ask the
    switch's state (a cheap GET that carries no position) before a position is read and sent after
    the tab was hidden or more than a few minutes passed. Tests: unit (the sender stops on the
    message; no read after stop) and an e2e with two pages of one member: off in one, the other
    sends nothing more (count the POSTs).
38. The words must say what is kept after "Where I am now" alone. Under the button's lead, in the
    sheet and on `/me`, one more line (bn / en), and SPEC §5 gets the same line in the same commit,
    marked as the orchestrator's wording (owner-changeable):
    bn "শুধু সবশেষ অবস্থানটি জমা থাকে। “আমার অ্যাকাউন্ট” পাতা থেকে যেকোনো সময় মুছে ফেলতে পারবেন।"
    en "Only your latest position is kept. You can delete it any time on your account page."
    The stored-position row's lead on `/me` also says before the tap that deleting it turns
    "Keep my area where I am" off.
39. `src/lib/follow/state.ts` `startSync` re-sends the whole device list as adds by hand, so a
    device that signs out and in again turns an automatic follow into a permanent one. The re-send
    on sync start does not pass `byHand`.
40. Choosing the union after "Where I am now" leaves the upazila followed too: say so in one short
    line by the union button ("the upazila stays in what you follow"), bn and en.
41. `WhereIAm.tsx` and `HereToggle.tsx`: one element flips between `role="status"` and
    `role="alert"`; give each role its own always-mounted element. Words (bn): `contrib`
    `position.blocked` → "আপনার অ্যাকাউন্ট বন্ধ করা আছে, তাই অবস্থান ব্যবহার করা যাবে না।"
42. A first-load budget test for `/me` (signed out and for a member with the switch on), at the
    numbers measured on the production build at the gate plus 2 KB, so growth is seen.

## Part d — from the review of part b (25 December 2026)

No blocker, no major. Built by the builder of items 19–29.

43. `JoinSheet.tsx`, the passkey sign-in: when the prompt ends at once with NotAllowedError (the
    phone has no passkey for this site, or the person closed it), the tap must not look dead. Show
    one neutral line that says nothing about any account:
    bn "পাসকি দিয়ে ঢোকা হয়নি। মোবাইল নম্বর বা ইমেইল দিয়েও ঢুকতে পারেন।" /
    en "Passkey sign-in did not finish. You can also use your mobile number or email."
    (name only the ways really set up, as `waysWords()` does).
44. `JoinSheetLazy.tsx` `JoinSheetFailed`: the browser's Back button closes the dialog and stays on
    the page, as the sheet itself does (one history entry, removed on close). e2e for Back.
45. `alphasms.ts` `alphaBalance`: both asks send `cache: 'no-store'`.

For the owner when the Facebook app is set up (not a fix): compare the "f" mark with Meta's brand
file.

For the release note (not a fix): with sign-up on, `/me` no longer offers the old "name plus
passkey" way to make a new account; a new person joins by a code and may add a passkey after.
Existing passkey members sign in from every entry point.
