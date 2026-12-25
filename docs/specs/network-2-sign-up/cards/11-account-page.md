# C11 — Account page: ways, area, stored position

Step: network step 2 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). Runs beside C13 (different files).

**Goal.** `/me` for a member: ways masked, add and remove, the area and the toggle, "position stored, last sent …" with its delete button.

**Checks to make true:** B17, B18, B29, B34 (SPEC §4).

**Read (and only this):** `CLAUDE.md`; `docs/FACTORY.md` §1–5; SPEC §4 (those checks), §5, §6, §7; PLAN §2 o; "C11"; PLAN "C11" and the files it lists under Read; ARCHITECTURE "Development"; the handoffs of the cards before yours for the names they export.

**Touch:** the files PLAN "C11" lists under Touch. Nothing else without a reason in the handoff.

**Tests first:** the tests PLAN "C11" and PLAN §7 name for B17, B18, B29, B34: written first, seen to fail, then made to pass.

**Done means:**
- those tests pass; `pnpm typecheck` and `pnpm lint` pass;
- the page source holds no full address and no coordinate; the last way cannot be removed; an address of another account says "sign in with it instead" only after the right code;
- the delete button removes the stored position and turns "keep" off; an old passkey account signs in from the sheet and adds a number;
- the handoff says what was built, what was not, every decision you took, and the tokens you used.

**Mind:**
- delete account is C12;
- the look meets the owner's bar; screenshots at 360×740 in bn and en into your scratch folder;
- never apply a migration to the live database and never edit `~/services/deshmap/deshmap.env`: the orchestrator does both. Never edit an applied migration file;
- the test database and the live `app` schema are shared with sessions running now: use ids, names (`e2e…`) and addresses (`@example.com`, numbers made at random) of your own, and clean up only your own rows;
- no real address, number or position in code, tests, fixtures or the handoff; never print or commit a secret; the contact key in tests is made at random;
- words in `bn` and `en`; 360 px wide, buttons 44 px; no new dependency;
- do not run the full e2e suite or a build: the orchestrator does that at merge. Run your own spec files and the unit and integration tests you touched;
- push after every commit; before pushing, grep your diff for private persons' names.

**Yours:** branch `net2-c11-account-page` (from `net2-step`) · worktree `.claude/worktrees/net2-c11` · dev and e2e port 3246 · scratch `/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/net2/c11` · handoff `docs/handoff/87-net2-c11-account-page.md`.

## From the review of part a (25 December 2026)

Part a was reviewed with no blocker and no major. Part b does these first, tests first:

1. `removePasskey` in `src/lib/auth/accounts.ts` does not refuse a blocked account, while `removeWay`
   and `addWay` do. Read `blocked_at` in the query that locks the account and answer `blocked`;
   `src/app/api/auth/passkeys/[id]/route.ts` answers 403 `blocked` for it, only while the sign-up switch
   is on (with the switch off the address stays exactly as step 1 left it).
2. `POST /api/auth/way/add` and `DELETE /api/auth/way/[id]` are limited per network address only. Add a
   limit per account to each (one small rule in `src/lib/contrib/limits.ts`; pick the numbers from the
   neighbours and say them in the handoff).
3. `src/lib/auth/last-way.int.test.ts` has no parallel test for adding: add one where several
   connections add ways at once to an account that has `MAX_WAYS - 1`, and one where two add the same
   address (exactly one succeeds).
4. Reword `contrib.me.passkey.last` (bn and en) to mean "this is your only way to sign in", and put
   into `docs/SPEC.md` §8 the sentence handoff 87 gives in place of "The last passkey of an account
   cannot be removed."

## From the review of C7, the area step (25 December 2026): part c does these first

Two majors. Both are fixed by the builder of part c (the same builder as C8 part b and C9 part b),
tests first.

1. The area step and the passkey offer promise "later on your account page" (`join` words
   `area.later`, `offer.later`). Today `/me` has no area chooser. Part c makes both lines true:
   - the area row on `/me` lets a member choose an area when there is none and change it when there
     is one (the same search and the same five kinds of place as the area step; one shared
     component, loaded lazily, not a copy);
   - a signed-in member with no passkey can add one from `/me`. If part b (C11b) already left that
     in place, add an e2e that proves it; if it did not, build it here.
   An e2e proves each promise: skip the area in the sheet, open `/me`, choose it there; skip the
   passkey, open `/me`, the add button is there. If one of the two cannot be built in this card,
   remove that sentence from the words instead and say so in the handoff. The sign-up switch never
   goes on with a line that nothing keeps.
2. The area step never says that choosing an area also follows it; a person learns it only after
   choosing. One more line under `area.helper`, in both languages:
   bn "বেছে নিলে এলাকাটি আপনার অনুসরণের তালিকাতেও যোগ হবে।" /
   en "Choosing it also adds it to what you follow."
   It must still fit at 360×740 with the search list open (the skip button reachable by scrolling
   the panel is acceptable; nothing cut).
