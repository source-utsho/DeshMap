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
