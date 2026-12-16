# How sessions work on DeshMap

DeshMap is built by agent sessions: an orchestrator, plus builders and reviewers it starts for small
cards. These rules keep that safe and affordable.

**Why the rules exist.** From 9 to 12 Dec 2026, about 180 sessions read about 4.9 billion tokens, 95% of
it the same context read again at every step. Three things caused it:
- briefs that said "read all the docs" (about 120k tokens before any work);
- sessions of about 300 steps;
- checks that re-ran every suite and the data rebuild each round.

## 1. Cards

- One card is one change a reviewer can read in one sitting: a rule, a screen, a source, a fix list.
  Split anything bigger.
- The brief is one page:
  - goal;
  - files and doc sections to read (docs/README.md);
  - what "done" means;
  - the tests to run;
  - what is out of bounds;
  - the dev port, the branch and a private scratch folder.
- Never say "read all docs". Point to the sections.
- A fresh session per card. A session that has done its card stops and writes its handoff; it does not
  carry on to the next card.

## 2. Roles per card

- **Builder:** builds, runs the targeted tests (below), commits, pushes, writes `docs/handoff/NN-*.md`.
- **Reviewer:** a different session. It reads the diff and the handoff, then checks only what the card touches:
  - targeted tests;
  - a sample of the data the change affects;
  - a screenshot of the screen it changes.

  Findings are graded by severity:
  - **blocker or major:** wrong data shown, private data, security, data loss, a broken journey;
  - **minor:** everything else, put on a list for later.
- **At most one fix round,** by the builder's successor, then a short re-check of those findings only.
  What is still open after that goes to the orchestrator, who decides with the owner.
- No design critic and no second full review per card. The broad review panel runs once, before going
  public.

## 3. Tests

- **Builders and reviewers:**
  - unit tests for the files they touched (`pnpm vitest run <paths>`);
  - `pnpm typecheck`;
  - the e2e specs for the screens they changed (`E2E_PORT=<port> pnpm test:e2e <spec>`);
  - `etl/build/test_rules.sql` for rule changes.
- **The full gates run once, at merge, by the orchestrator:**
  - typecheck, lint, test, test:int, build;
  - full e2e and `E2E_PROD=1`;
  - `pnpm test:data` after a pub rebuild.
- A pub rebuild (20–40 min) only when a card changes the build. Run it in the background, then wait
  for it to finish. Never poll it in a loop: every poll is a full step.

## 4. Output and context

- Keep tool output short: `| tail -20`, `grep` for failures, `wc -l` instead of printing rows.
- Test logs and query results go to the scratch folder; read only the lines needed.
- Do not paste whole files or long SQL results into the conversation.

## 5. Running sessions

- **The orchestrator asks the owner before** starting anything with more than one session. It says what
  will run, how many sessions, and a rough cost.
- **Parallel cards only when they touch different files.**
  - At most two data cards at a time, because they share one pub.
  - Each session gets its own worktree (`.claude/worktrees/<card>`), branch, dev port and scratch folder.
- **Push after every commit** (`git push -u origin <branch>`), so a usage-limit stop loses nothing.
- **Grep the diff for private persons' names before pushing.** The repo is public. Officials' names are
  allowed; private persons, beneficiaries and individual consultants are not.

## 6. Docs

- Docs say how things are now. Change the paragraph; do not append "fix round" sections.
- Session history goes to the handoff file; old records go to `docs/history/`.
- See docs/README.md for what to read.

## 7. The warehouse is another repo

Warehouse cards follow that repo's change process (PR, CI, scratch DB, `engine-deploy.sh`, records
with LOG and UNDO) and the memory notes. Private persons' data follows the owner's rule of
11 Dec 2026:
- names only in a locked table;
- ID and phone numbers only as fingerprints;
- raw pages kept as received.
