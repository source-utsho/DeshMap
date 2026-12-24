# How sessions work on DeshMap

DeshMap is built by agent sessions: an orchestrator, plus a planner, builders and reviewers it starts
for small cards. These rules keep that correct, safe and affordable.

**Why the rules exist.** From 9 to 12 Dec 2026, about 180 sessions read about 4.9 billion tokens, 95% of
it the same context read again at every step. Three things caused it:
- briefs that said "read all the docs" (about 120k tokens before any work);
- sessions of about 300 steps;
- checks that re-ran every suite and the data rebuild each round.

Since 24 Dec 2026 the owner also asks that everything is built from a written spec and plan, never
improvised in one long session. Section 0 is that path.

## 0. From idea to release

Every step of work (a feature, a slice, a source) goes through these stages, in order. A stage that
is skipped is said so in the handoff, with the reason.

| Stage | Who | Output | Done when |
|---|---|---|---|
| 1. Spec | orchestrator, with the owner's answers | `docs/specs/<step>/SPEC.md` | every acceptance check can be tested, and the owner's rulings it rests on are named |
| 2. Plan | a planner session that reads the code | `docs/specs/<step>/PLAN.md` | data, routes, files, the switch, the cards and their order, and the test that proves each check are written down |
| 3. Cards | orchestrator | one brief per card in `docs/specs/<step>/cards/` | each card fits section 1 and names the checks it must pass |
| 4. Build | one builder per card | branch, tests, handoff | the card's tests pass; tests were written before the code they test |
| 5. Review | one reviewer per card, a different session | findings by severity | no blocker or major is open after at most one fix round |
| 6. Gate | orchestrator, once per merge | full gates (section 3) | all pass on the merged tree |
| 7. Walk | orchestrator | screenshots at 360×740 against each acceptance check, in the step's record folder | every check is seen to hold on a running build, in Bangla and English |
| 8. Release | whoever holds the deploy | release id and the id to roll back to | the owner is told what to open and what changed |
| 9. Record | orchestrator | tokens per card, what was learnt | a lesson that changes how we work is written into this file |

Rules for the path:
- **The spec says what and why, in words the owner can read.** No file names. Each acceptance check
  has an id (`A1`, `A2`, …) and reads "when …, a person sees / can …".
- **The plan says how.** It is made from the code as it is, not from memory. It names what is
  reused before anything new. It says which check each test proves.
- **A step that takes more than one card ships behind a switch that is off** (a setting read on the
  server). Cards merge to `main` one by one; the switch goes on when the whole step has passed its
  walk. Nothing half-built is seen on the live site.
- **A written rule changes in the same pull request as the code that carries it out,** never before.
  That holds for `CLAUDE.md` and `docs/SPEC.md`.
- **Specs and plans are kept.** When the step is released, what is true now moves into the docs
  (SPEC, DESIGN, ARCHITECTURE); the spec folder stays as the record of why.

## 1. Cards

- One card is one change a reviewer can read in one sitting: a rule, a screen, a source, a fix list.
  Split anything bigger.
- The brief is one page:
  - goal, and the acceptance checks of the spec it must make true;
  - files and doc sections to read (docs/README.md);
  - what "done" means;
  - the tests to write first and the tests to run;
  - what is out of bounds;
  - the dev port, the branch and a private scratch folder.
- Never say "read all docs". Point to the sections.
- A fresh session per card. A session that has done its card stops and writes its handoff; it does not
  carry on to the next card.

## 2. Roles per card

Standing briefs for the roles are in `.claude/agents/` (planner, builder, reviewer). A session started
outside the repo does not load them: start a general agent and point its brief at the file.

- **Builder:** writes the failing tests for the card's checks, builds until they pass, runs the
  targeted tests (below), commits, pushes, writes `docs/handoff/NN-*.md`.
- **Reviewer:** a different session. It reads the diff, the card and the handoff, then checks only what the card touches:
  - targeted tests;
  - each acceptance check of the card, on a running build;
  - a sample of the data the change affects;
  - a screenshot of the screen it changes.

  Findings are graded by severity:
  - **blocker or major:** wrong data shown, private data, security, data loss, a broken journey, an
    acceptance check that does not hold;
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
- **Token use is written down per card** (builder, reviewer, fix round) in the step's `PLAN.md`, so
  the next batch's cost is a measured number.

## 6. Docs

- Docs say how things are now. Change the paragraph; do not append "fix round" sections.
- Session history goes to the handoff file; old records go to `docs/history/`.
- A spec folder (`docs/specs/<step>/`) says what a step set out to do and why; `docs/specs/README.md`
  says what goes in it.
- See docs/README.md for what to read.

## 7. The warehouse is another repo

Warehouse cards follow that repo's change process (PR, CI, scratch DB, `engine-deploy.sh`, records
with LOG and UNDO) and the memory notes. Private persons' data follows the owner's rule of
11 Dec 2026:
- names only in a locked table;
- ID and phone numbers only as fingerprints;
- raw pages kept as received.
