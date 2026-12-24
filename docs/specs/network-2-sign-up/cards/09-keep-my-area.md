# C9 — "Keep my area where I am"

Step: network step 2 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). Runs alone, after C8.

**Goal.** `setHere`, its address, `here-now.ts`, `HereToggle`; the start place and the flag in `signup`.

**Checks to make true:** B31, B35 (SPEC §4).

**Read (and only this):** `CLAUDE.md`; `docs/FACTORY.md` §1–5; SPEC §4 (those checks), §5, §6, §7; PLAN §2 n; Risks 5, 9; PLAN "C9" and the files it lists under Read; ARCHITECTURE "Development"; the handoffs of the cards before yours for the names they export.

**Touch:** the files PLAN "C9" lists under Touch. Nothing else without a reason in the handoff.

**Tests first:** the tests PLAN "C9" and PLAN §7 name for B31, B35: written first, seen to fail, then made to pass.

**Done means:**
- those tests pass; `pnpm typecheck` and `pnpm lint` pass;
- off until turned on; on: opening the bare address sends one position and shows that upazila; 100 m sends nothing, 300 m a minute later sends one;
- nobody else sends: a visitor, and a member with it off, press "Near me" and start the live map with a granted position, and the request log holds no position call and no request for `here-now`;
- `map-budget` passes with the switch on;
- the handoff says what was built, what was not, every decision you took, and the tokens you used.

**Mind:**
- no high-accuracy watch is started for this; never a permission prompt on opening;
- the live map's behaviour and `applyFollowOps` stay as they are;
- never apply a migration to the live database and never edit `~/services/deshmap/deshmap.env`: the orchestrator does both. Never edit an applied migration file;
- the test database and the live `app` schema are shared with sessions running now: use ids, names (`e2e…`) and addresses (`@example.com`, numbers made at random) of your own, and clean up only your own rows;
- no real address, number or position in code, tests, fixtures or the handoff; never print or commit a secret; the contact key in tests is made at random;
- words in `bn` and `en`; 360 px wide, buttons 44 px; no new dependency;
- do not run the full e2e suite or a build: the orchestrator does that at merge. Run your own spec files and the unit and integration tests you touched;
- push after every commit; before pushing, grep your diff for private persons' names.

**Yours:** branch `net2-c9-keep-my-area` (from `net2-step`) · worktree `.claude/worktrees/net2-c9` · dev and e2e port 3244 · scratch `/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/net2/c9` · handoff `docs/handoff/85-net2-c9-keep-my-area.md`.

## From the review of part a (25 December 2026)

Part a was reviewed with no blocker. Part b does these first, tests first:

1. **A follow made by hand must never be removed by "off" (major).** Today: "here" puts an automatic
   follow on place A; the member then taps Follow on A; turning "here" off removes that follow, because
   the ordinary follow path (`src/lib/follow/store.ts`) leaves `auto = true` on the row that exists.
   A hand follow of a place that already has an automatic follow clears `auto` on it (as `setArea`
   does). Integration test: here on (auto follow on A) → follow A by hand → here off → A is still
   followed; and the same with here moving on to place B.
2. Account deletion: one integration test that `deleteAccount` leaves no position row and no
   automatic follow for an account with "here" on (the first review did not exercise it).
3. Read the three lines part a changed in `e2e/net2-position-request.spec.ts` and say in the handoff
   that nothing of C8 part a's checks was loosened (or restore what was).
4. The `dm-here-now` event says `stopped` on every unmount of the panes, not only on a real "off":
   the switch on the screen takes its state from the server (`hereOf`) and from `turnHere`'s answer,
   never from that event alone.
5. While "here" is on, the place the member is in is followed (B31); if the member unfollows it by
   hand, the next position in the same upazila follows it again. The screen says so in one plain line
   beside the switch ("while this is on, the place you are in is followed"), in bn and en.
6. Handoff note: the sender reads one fresh, low-accuracy fix a minute while the tab is visible
   (`maximumAge: 0`), which costs some battery; and on a phone whose browser cannot say whether
   location is already allowed (Safari), nothing is sent until the member presses the switch or
   "Where I am now" in that visit. Say both plainly on the screen's help line if space allows.
