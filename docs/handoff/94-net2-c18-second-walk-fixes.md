# net2 C18: fixes from the second walk

Card: the section "Second walk (25 December 2026)" of
`docs/specs/network-2-sign-up/cards/17-walk-fixes.md` (the ruling; the walker's notes were read for
detail). Branch `net2-c18-second-walk-fixes` (from `net2-step`, merged with `origin/net2-step`
before the last push). No server change (no route, no `src/lib/auth`, no migration). No new
dependency.

## Majors

1. **Every position line tells the present state: built, first.** Cause: the three controls that
   change the one stored position ("Where I am now", "Keep my area where I am", "Delete it" on
   `/me`) each kept their own last line and never heard the others. New `position-said.ts`: each
   control, after the server's answer, says `stored` or `deleted` on one window event (which
   control, what, when; never a position), and the others follow at once:
   - the switch clears its result lines ("Off. The stored position was deleted.", "Off. No
     position was stored.", "On, but no place yet." and any problem) when another control stores
     or deletes; on "Delete it" it also shows off at once (the server turned it off);
   - the placed card's "Your position is stored (only the latest)…" goes when the position is
     deleted and comes back if one is stored again;
   - "Where I am now"'s own problem line goes when another control acts;
   - the `/me` row "Your stored position" changes at once ("Stored, last sent …" / "No position
     stored"), its "Deleted" line goes when one is stored again, and its own delete no longer shows
     "Stored" beside "Deleted" until the refresh; the page is read again after each, and the
     server's next word replaces the at-once state.

   Orders checked (sheet and `/me`): on → off → Where I am now (the walk's N2); Where I am now → on
   → off; Where I am now → on; on → Where I am now; off with nothing stored → Where I am now; on
   refused ("no place yet") → Where I am now; Where I am now → on refused (the old position stays
   stored: the line stays, true); on → Delete it; Delete it → Where I am now; Delete it → on;
   Where I am now (card still open) → on → off and → Delete it on `/me`; on → off → on again.
   In each, no two position lines on screen disagree. The first five sheet orders and the `/me`
   orders where-then-row, on/off-then-row and on-then-Delete are in the e2e.
2. **Switch on, place known → the step goes on: built.** `HereToggle` tells the step what it shows
   (`onShown`); with it on and its place known (and nothing placed by "Where I am now") the step
   shows a card at the top in the switch's own words ("এখন এখানে: … উপজেলা। আপনি এখানে থাকা
   পর্যন্ত এটি অনুসরণ করা হচ্ছে।"), the offered place below it looks unchosen (item 3), and a
   primary "এগিয়ে যান" / "Continue" sits above "এখন নয়" (which stays). Continue goes to the passkey
   offer with `here: true`; its line says the same "এখন এখানে: …" words (new `join.here.place`,
   `.full`, `.now`, a unit test holds them equal to `contrib.position.here.*`), with a pin icon,
   never "আপনার এলাকা". The server is not changed: the e2e checks `area_place_id` stays null.
3. **The offered place is a thing to tap: built.** "{place} বেছে নিন" / "Choose {place}"
   (new key `join.area.offered.choose`; `area.offered` unchanged under it), a chevron, the plain
   card look (border, surface); the filled green look only once chosen (`data-chosen`). The same
   chooser on `/me`.

## Minors built

N4 the add buttons on `/me` (email, number, Facebook, passkey) share the Facebook button's look:
outlined, full width, 48 px, icon and label at the start (`ADD_BUTTON`; the passkey one in
AccountPanel only on the switch-on path). N5 "হ্যাঁ, এখনই মুছুন" has the ways' red outline;
"অ্যাকাউন্ট রাখুন" stays primary with the focus. N7 retry page body "মাঝপথে থেমে গেছে, বা অনেক সময়
পেরিয়ে গেছে। আবার চেষ্টা করুন।" / "It stopped halfway, or took too long. Try again."; button
"ঢোকার উপায়গুলো দেখুন" / "See the ways to sign in". N8 Privacy (sign-up parts, switch on only):
"৬ সংখ্যার", "সব ফোন ও কম্পিউটার থেকে আপনি বেরিয়ে যান।" (en "You are signed out on every phone and
computer.", my alignment), "এই ব্রাউজারের নিজস্ব পরিচয়টি কোনো অ্যাকাউন্ট নয়, তাই থেকে যায় …";
"থাক" for the `/me` area chooser's cancel; delete panel "অপেক্ষায় থাকা পাঠানো তথ্য" (SPEC §5's
"Delete, what happens" row changed in the same commit). N9 "নম্বর বদলান" / "ইমেইল বদলান": accent,
underlined, 44 px. N10 More starts "সেই এলাকার অনুসরণ বন্ধ করলেও…" (en "If you unfollow that
place…"). N11 `/following` line "যোগ দিলে যা অনুসরণ করেন, তা যেকোনো ফোনে পাবেন।" / "Join, and you
will have what you follow on any phone." (true with nothing followed; the list is on the device,
so the server cannot pick a variant, and JoinBanner gets no new import).
Not built, by the card: N6, N12.

## Decisions

- One window event, not a shared React state: the sheet and `/me` draw the controls in separate
  trees (PositionWords providers, server-page islands). Lazy chunks only; nothing new in
  JoinBanner, JoinButton, JoinReturn or the feed.
- The switch's line under it still says the place when the card at the top says it too: it is the
  answer where the finger is; the card is what the step goes on with.
- `area.continue` is a join key (no contrib-words flash in the sheet); its words equal the name
  step's and the placed card's.
- The passkey offer's here line uses a pin icon, not the check mark of a chosen area.
- With the switch on and the place unknown (refused, no place yet), no card and no Continue: the
  chooser and "এখন নয়" as before.
- "Not now" with the switch on leaves the switch on and the offer without a here line (the card
  keeps "এখন নয়" for the person who wants neither).
- DESIGN's "Join sheet → Area" updated for items 1–3 (one file beyond the card's list, for the
  record).
- Every string also seen with the switch off is untouched; all reworded keys are sign-up-only
  (checked by grep: `keepHere.follows`, `me.area.cancel`, `facebook.retry.*`, `entry.following`,
  `delete.what`, the Privacy sign-up parts).

## Tests

- First, failing at the walk's own spots (12 of 12, run 1), then passing:
  `e2e/net2-walk-fixes.spec.ts` "C18 second walk": item 1 sheet (on → off → Where I am now; Where
  I am now → on → off), item 1 `/me` (row stored before any other press; on/off; on → Delete it),
  items 2 and 3 sheet (verb, chevron, unchosen look; card + Continue on; gone off; the offer's
  here line; no chosen area on the server). Added after: N4/N5 on `/me`. `net2-facebook.spec.ts`
  pins the retry body and button. Unit: `position-said.test.ts`, `area-client.test.ts`
  (areaOfferKey/hereKey, the here words equal the switch's, the offered verb),
  `delete-client.test.ts` (the delete row's new words).
- Results (after merging `origin/net2-step` at c136d3d): `pnpm typecheck` and `pnpm lint` clean;
  `pnpm test` 153 files, 1753 passed. The seven named net2 specs (both projects): first run 232
  passed, 5 failed, 13 skipped; the 5 were the environment (map `data-state=error` under load ×3,
  `ERR_NETWORK_CHANGED` / no hydration ×2 in net2-facebook) and passed on one rerun
  (`--last-failed`: 5 passed). `net2-off` 12 passed, spec unchanged. No production build (none
  asked); nothing new is imported into JoinBanner, JoinButton, JoinReturn or the feed.

## Screens

Every changed state at 360×740 in bn and en in the session's scratch folder `net2/c18/shots/`,
named after the walk's files (`02-mobile-h-area-before`, `08-extra-keep-on-top`,
`08-extra-keep-on-bottom`, `08-extra-keep-on-continue-offer`, `02-mobile-m-where-placed(-p2)`,
`02-mobile-m2-where-then-off`, `06-me-k-where-placed(-p2)`, `06-me-a-start-p1`, `06-me-j-chooser`,
`06-me-q-delete-open`, `02-mobile-c-code-preview`, `03-email-c-code`, `02-mobile-i-area-more-open`,
`04-facebook-c/d`, `07-privacy-*`, `03-email-a-following`), each looked at.

## Tokens

About 0.9 M tokens in the session.
