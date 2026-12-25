# C17 — fixes from the walk

Step: network step 2 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). After every other screen card; before
the gates. One builder, then the walk again on what changed.

The walk (25 December 2026, every flow at 360×740 in Bangla and English, 231 screenshots) found no
blocker, twelve majors and eighteen minors: nothing cut or broken, the position lines honest, but
small false labels, mixed words, a toast lying over pages and an area step that reads like a
contract. The walker's notes, with the screenshot for each finding and every Bangla line to change,
are given to the builder as a scratch file (not in the repo). This card is the orchestrator's ruling
on each.

**The one rule over all of it:** with the sign-up switch OFF every screen and every string is as it
was (`e2e/net2-off.spec.ts` still passes unchanged). A word that also shows with the switch off is
not reworded here: the screen picks a new key when the switch is on.

## Majors (all built)

1. Toast. A sign-up toast goes away by itself after about 6 seconds (longer for a line with an
   action), can be dismissed, and never lies over a heading or over the line it reports for the
   whole visit. If the toast part is shared with the rest of the site, add a duration option and
   use it only from sign-up's toasts; the first load of `/` is 169.5 KB of 170: measure.
2. After joining or signing in from the feed or `/following`, the Join banner goes when the sheet
   closes, with no late jump of the page.
3. The name step's button: "এগিয়ে যান" / "Continue" for a new person (the area step follows).
4. The code step's button: "নিশ্চিত করুন" / "Confirm" (it is the same button for joining and for
   signing in).
5. The sheet's promise says only what the code does and what Privacy says. DeshMap sends nothing
   to a number or address but sign-in codes (what else it may send is the owner's to decide later).
   New words, and SPEC §5's row changed in the same commit (orchestrator's wording,
   owner-changeable):
   bn "আপনার নম্বর, ইমেইল বা Facebook কাউকে দেখানো হয় না। DeshMap এগুলো তালাবদ্ধ করে রাখে, শুধু
   আপনাকে আবার ঢুকতে দেওয়ার জন্য।"
   en "Your number, email or Facebook is shown to nobody. DeshMap keeps them locked, only to let
   you sign in again."
   (The variants that name only the ways set up follow the same pattern.)
6. One word list for everything sign-up shows (the sheet, `/me` with the switch on, the sign-up
   parts of Privacy and Terms, the console card): ঢুকুন / ঢুকে আছেন / বের হোন / ঢোকার কোড /
   ঢোকার উপায়; ইমেইল (never ই-মেইল); সবশেষ; ঠিক (not সঠিক) except in the position lines of SPEC
   §5, which keep their words; Facebook in Latin letters. The brand's spelling on Privacy and Terms
   stays as those pages already have it.
7. The account page is “আমার পাতা” / “My page” in every sign-up line (`area.later`, `offer.later`
   and the rest).
8. The area step is calm. Visible before any tap: the heading, the helper, the offered place, the
   search, "Where I am now" with SPEC §5's line and the "only the latest is kept" line, and the
   switch with SPEC §5's line. The second paragraph under the switch (following, battery, some
   phones) is folded behind "আরও জানুন" / "More" (a real disclosure a keyboard and a screen reader
   can open), rewritten in short plain sentences. The switch's result line shows directly under
   the switch. What the position rule requires stays on screen before the tap: the exact position
   is sent, only the latest is kept, shown to nobody, how to delete.
9. After "Where I am now" is pressed and the place is set, one line says it:
   bn "আপনার অবস্থান জমা হয়েছে (শুধু সবশেষটি)। “আমার পাতা” থেকে মুছে ফেলতে পারবেন।"
   en "Your position is stored (only the latest). You can delete it on “My page”."
10. "পাসকি যোগ করুন" / "Add a passkey" when the member has none; "আরেকটি…" / "Add another…" only
    when there is one.
11. The Facebook return with no flow (today a bare page): the person lands on a DeshMap screen in
    DeshMap's look with the retry line. A redirect to the feed with `#join=retry` is the simple
    way; if handoff 86 gives a reason it must stay a page, give that page the site's layout, type
    and buttons instead. The retry line adds, for an in-app browser: open DeshMap in the phone's
    own browser if this keeps happening (bn and en, plain).
12. The ways step tells a returning member this is also how to sign in:
    bn "আগে যোগ দিয়ে থাকলে একই নম্বর, ইমেইল বা Facebook দিয়ে ঢুকুন।" (only the ways set up).

## Minors

Built: m2 (one spelling), m3 (one word for both "Not now" buttons: "এখন নয়"), m4 (Facebook's
lines appear under the Facebook button), m5 (the countdown's contrast meets 4.5:1), m6 ("নম্বর
বদলান" on the number path, "ইমেইল বদলান" on the email path), m7 (a short "check the spam folder"
hint on the email code step), m10 (the delete "done" line agrees with "all phones"), m11 (the
remove confirmation says the thing once; the confirm button is styled as the dangerous one), m12
(one focus ring), m13 (inside `/me` no line says "from My page"), m14 (no dangling "অথবা"), m17
(the console writes Facebook), m18 (a short hint under "পাসকি দিয়ে ঢুকুন": "আগে পাসকি বানিয়ে
থাকলে").
Not built here: m1 (a union with no Bangla name in the data: a data matter, noted for the location
work), m8, m9, m15, m16 (taste; left).

**Yours:** branch `net2-c17-walk-fixes` (from `net2-step`) · worktree `.claude/worktrees/net2-c17` · port 3241 · scratch `/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/net2/c17` · handoff `docs/handoff/93-net2-c17-walk-fixes.md`.

## Second walk (25 December 2026): what it found, and the ruling

The second walk (140 screenshots, 360×740, bn and en) found all twelve majors fixed on screen, no
blocker, and three new majors, all in the position part of the area step. One builder
(branch `net2-c18-second-walk-fixes`, worktree `.claude/worktrees/net2-c18`, port 3243, handoff
`docs/handoff/94-net2-c18-second-walk-fixes.md`); the orchestrator then looks at the changed
screens itself. Tests first for 1–3.

1. **A line that says "deleted" beside one that says "stored" (walk N2). Done first: it is a false
   statement about a member's position.** In the sheet, after the switch was turned off ("বন্ধ। জমা
   থাকা অবস্থান মুছে ফেলা হয়েছে।") and "Where I am now" then pressed, the old "deleted" line stays
   under the switch while the new line says the position is stored. On `/me` "Your position is
   stored" stands above "No position stored" until Done is pressed. Rule: every position line on
   screen tells the present state. The switch's result line is cleared (or replaced) whenever a
   position is stored or deleted by another control; the stored-position row on `/me` changes at
   once when "Where I am now" stores one and when anything deletes it. An e2e walks: switch on →
   off → "Where I am now" → no "deleted" line anywhere; and on `/me`: "Where I am now" → the row
   says stored before any other press.
2. **With the switch on the step has no way forward but "এখন নয়" (walk N1).** When the switch is
   turned on and the place is known, the step shows what it shows after "Where I am now": the card
   at the top names the place the member is in ("এখন এখানে: … উপজেলা। আপনি এখানে থাকা পর্যন্ত
   এটি অনুসরণ করা হচ্ছে।" / the en line that exists), the offered place below it no longer looks
   chosen, and the primary button "এগিয়ে যান" / "Continue" goes on. The passkey offer's area line
   then names that place in the same words as the switch's line (it is where the member is now, not
   a chosen area: say "এখন এখানে", never "আপনার এলাকা"). The server is not changed: "keep" on does
   not set a chosen area (PLAN §2 m), and "এখন নয়" stays for the person who wants neither.
3. **The offered place must look like the thing to tap (walk N3).** Before anything is chosen it is
   a button with a verb and a chevron: "{place} বেছে নিন" / "Choose {place}", with the line "মানচিত্রে
   আপনি যে এলাকা দেখছিলেন" under it. The filled green "chosen" look appears only after it is
   chosen. The existing key for its name is not reworded if another screen uses it: add a key.

Minors built: N4 (the add buttons on `/me` share one style and one width); N5 ("হ্যাঁ, এখনই মুছুন"
is the danger-styled button; "Keep my account" stays the primary one with focus); N7 (the retry
page's body does not repeat its title; its button reads "ঢোকার উপায়গুলো দেখুন" / "See the ways to
sign in", since that is what it does); N8 (in the sign-up parts of Privacy, switch on only: "৬
সংখ্যার", "সব ফোন ও কম্পিউটার থেকে…", the garbled device-identity sentence reworded plainly as
"এই ব্রাউজারের নিজস্ব পরিচয়টি কোনো অ্যাকাউন্ট নয়"; "থাক" for cancel on the `/me` area chooser;
"অপেক্ষায় থাকা জমা" in the delete panel → "অপেক্ষায় থাকা পাঠানো তথ্য"); N9 ("নম্বর বদলান" /
"ইমেইল বদলান" look like links: the accent colour and an underline, 44 px target); N10 (the first
sentence under "আরও জানুন" does not repeat the lead); N11 (the `/following` banner does not say
"এই অনুসরণগুলো" when nothing is followed).
Not built: N6 (the toast's place: it is the site's shared toast and now goes after 6 seconds),
N12 (two addresses with the same shortened form: the remove button already names the date; left).
