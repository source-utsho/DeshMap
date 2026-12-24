# Step 2 — the order of building, re-cut for parallel work

Owner, 25 December 2026: "can we swarm multiple agents and work on everything in the best perfect
and fastest way". The plan's order ran C6–C12 one after another. This page re-cuts it into waves.
The checks, decisions and tests of [PLAN](../PLAN.md) stand; only the order and five splits change.
A split card keeps its brief: part **a** is everything with no screen, part **b** the screen.

| Wave | Run together | Starts when |
|---|---|---|
| 1 | C2 · C3 · C12a | C1 merged, migration 161 live (done 25 Dec 02:32) |
| 2 | C4 · C5 · C8a · C10a | C2 and C3 merged |
| 3 | C6 · C9a · C11a · C13 | C4 and C8a merged |
| 4 | C7 · C10b · C11b | C6 merged (C11b also needs C11a) |
| 5 | C8b+C9b+C11c (one builder) · C12b | C7, C9a and C11b merged |
| 6 | C14, the gates, the walk | everything merged |

**The parts.** Files are those PLAN "CN" lists under Touch.

- **C12a** — `delete.ts`, `delete.int.test.ts`, the `account/delete` address, checked at request
  level. **C12b** — `DeleteAccount.tsx`, `/me`, words, `e2e/net2-delete.spec.ts` (with "join again:
  refused after the proof").
- **C8a** — `position.ts` and its tests, `COUNTRY` exported, the `position` address, the limits,
  the hard-rule sentence in `CLAUDE.md`, `docs/SPEC.md`, the position part of Privacy, and the
  request-level half of `e2e/net2-position.spec.ts`. **C8b** — `WhereIAm.tsx` in the area step,
  words, the screen half of that spec.
- **C9a** — `setHere`, `hereOf`, `use: 'here'`, the `here` address, `here-now.ts`, `Panes.tsx`,
  `page.tsx`, the B35 "nobody else sends" tests; "on" is set through the address in tests.
  **C9b** — `HereToggle.tsx` in the area step, words, the toggle's tests.
- **C10a** — `facebook.ts`, the `start` address, the callback, `e2e/fake-facebook.mjs`,
  `playwright.config.ts`, request-level tests. **C10b** — the button in `WaysStep.tsx`, the
  `JoinButton` fragment, words, the screen tests.
- **C11a** — the `way/add` and `way/[id]` addresses, `removePasskey` and "the last way", the name
  rule on the `account` address, `docs/SPEC.md` §8, request-level tests. **C11b** — `WaysPanel.tsx`,
  the ways on `/me`, `AccountPanel.tsx`, the old passkey account that adds a number.
  **C11c** — on `/me`: the area row, `HereToggle`, `PositionRow.tsx`; built with C8b and C9b.

**Rules for running side by side.**

- Each builder: own branch `net2-cN[a|b]-…` from `net2-step`, own worktree, own port, own scratch.
  Handoff file: the card's number, the part in the name (`88-net2-c12a-….md`).
- Browser tests of all sessions share the live `app` schema and the address 127.0.0.1. Limits are
  kept per network address, so every spec sends its own made-up `x-forwarded-for` (from
  `203.0.113.0/24` or `198.51.100.0/24`) and cleans only its own rows.
- **No test ever writes, resets or deletes a row of `app.send_count` in the live database, and no
  test asserts an exact total or an exact `stopped` list from it.** Its rows count real messages once
  the preview is on; a test may send codes (one more each, as a real send), never set the row. The
  daily stop is proved against `deshmap_test` (`code.int.test.ts`) and in unit tests with the engine mocked.
- A dev server and a browser cost memory on a shared machine: stop them as soon as a run ends.
- Two cards of one wave that changed the same file: the first to finish is merged; the other merges
  `net2-step` into its branch and settles the conflict itself, keeping both sides' work.
- Review: a different session per card, after the card is merged into `net2-step`; blockers and
  majors go back to a builder once. The gates run on the whole step before it goes to `main`.
