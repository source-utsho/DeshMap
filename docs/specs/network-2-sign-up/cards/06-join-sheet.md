# C6 — The sheet: ways, code, name, preview line

Step: network step 2 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). Runs alone (C6–C12 share the `join` word files).

**Goal.** `JoinButton`, `JoinSheetLazy`, `JoinSheet` with the ways, the code step, passkey sign-in and the name step; the three entry points; back on the same screen signed in.

**Checks to make true:** B1, B2, B3, B4, B6, B13, B14, B25, B27, B33 (SPEC §4).

**Read (and only this):** `CLAUDE.md`; `docs/FACTORY.md` §1–5; SPEC §4 (those checks), §5, §6, §7; PLAN §2 h, i, k, q; §4 (screens); SPEC §5 for every word on screen; PLAN "C6" and the files it lists under Read; ARCHITECTURE "Development"; the handoffs of the cards before yours for the names they export.

**Touch:** the files PLAN "C6" lists under Touch. Nothing else without a reason in the handoff.

**Tests first:** the tests PLAN "C6" and PLAN §7 name for B1, B2, B3, B4, B6, B13, B14, B25, B27, B33: written first, seen to fail, then made to pass.

**Done means:**
- those tests pass; `pnpm typecheck` and `pnpm lint` pass;
- joining by email (outbox) and by number (code under the preview line) works from the feed, Following and the account page, in bn and en on the phone project;
- the sheet's chunk is requested only after the tap; `map-budget` passes with the switch on;
- a way not set up is absent; a stopped way says so and names the others; reserved names are refused with a line;
- the handoff says what was built, what was not, every decision you took, and the tokens you used.

**Mind:**
- the look must meet the owner's bar (world-class, premium): read DESIGN's tokens and one existing sheet before drawing; take screenshots at 360×740 in bn and en into your scratch folder and name them in the handoff;
- Facebook's button arrives in C10; the area step in C7;
- never apply a migration to the live database and never edit `~/services/deshmap/deshmap.env`: the orchestrator does both. Never edit an applied migration file;
- the test database and the live `app` schema are shared with sessions running now: use ids, names (`e2e…`) and addresses (`@example.com`, numbers made at random) of your own, and clean up only your own rows;
- no real address, number or position in code, tests, fixtures or the handoff; never print or commit a secret; the contact key in tests is made at random;
- words in `bn` and `en`; 360 px wide, buttons 44 px; no new dependency;
- do not run the full e2e suite or a build: the orchestrator does that at merge. Run your own spec files and the unit and integration tests you touched;
- push after every commit; before pushing, grep your diff for private persons' names.

**Yours:** branch `net2-c6-join-sheet` (from `net2-step`) · worktree `.claude/worktrees/net2-c6` · dev and e2e port 3241 · scratch `/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/net2/c6` · handoff `docs/handoff/82-net2-c6-join-sheet.md`.

## From the review of C3 (25 December 2026)

C3 was reviewed with no blocker and no major. These points are in `src/app/page.tsx`, which this card
changes anyway, so they are done here, tests first:

1. `signup.join` as C3 left it means only "signed out". AND it with `signupLive()` (handoff 78), so the
   join button never shows on a site where no way of signing up is set up. PLAN §4's comment on `join`
   still reads the old way: the handoff of C3 (79) is right.
2. `currentAccount()` can answer `blocked`. Treat a blocked account as signed out on `/`: no `start`
   from its area, and no join button either (a blocked member is told on `/me`, not offered sign-up).
   Test: a blocked account that has an area opens `/` on the whole country.
3. Add the missing test for the page path of `startPlaceOf`: an area id that is gone from `pub.place`
   opens the whole country and throws nothing.

For the gate before release (not this card): on the production build, `/` for a signed-in member must
answer `Cache-Control: private, no-store` with no `s-maxage`, because the member's area is in the HTML.
