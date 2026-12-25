# Step 3 — how the cards are built

Every card brief in this folder points here. [SPEC](../SPEC.md) says what and why, [PLAN](../PLAN.md)
says how. This page holds what is the same for every card, and what step 2 taught.

## Order

Part 1 (the owner's go of 25 December 2026 covers part 1 only):
(1 ∥ 3a ∥ 8a) → (2 ∥ 3 ∥ 4) → (5a ∥ 6 ∥ 8) → (5b ∥ 7 ∥ 12) → (9a + 9b ∥ 13a + 13b ∥ 14) → (10 + 11 ∥ 15 ∥ 16)
→ sweep → gates → walk on a test server. Part 2 (17 to 33) starts after the owner has seen the measured cost.
Two cards joined by + have one builder, one after the other on one branch with a handoff each, and one
reviewer: they share their screens, and two sessions would read the same code twice (measured in wave 3).

3a and 8a need nothing from card 1. Card 1 is reviewed before any other card starts. A later card is
merged into `net3-step` when its builder is done, and reviewed at the same time by another session; a
blocker or major goes back once.

## Databases and settings

- **Nothing of this step touches the live database, the live uploads or a live key before the
  release.** Your launch message names a settings file. Load that one, never the live settings file.
  It points `DATABASE_URL` at a scratch database (made as `scripts/x4-scratch-db.sh` makes one, with a
  copy of `pub`), the integration tests at their own test database, and uploads at a private folder.
- `E2E_NET3=1` and the helpers that seed posts refuse a database named `deshmap`.
- The test database holds `app` only, like the real one, and the release runs your tests there. A test
  that joins posts with the map's tables makes the few tables and rows it needs itself, in a transaction
  that it rolls back, as `src/lib/data/capture.int.test.ts` does. So a function that reads both takes the
  database as an argument.
- Migration 170 belongs to card 1 and is frozen once card 1 is merged. If your card needs another
  column, do not edit it and do not add a file: stop on that point and say so in your reply.

## Reading

`CLAUDE.md`; this page; your card; in SPEC §4 the checks your card names and in §5 the words they
use; in PLAN the decisions your card names and its own block in §6; the handoffs of the cards it
builds on, for the names they export. Find parts with `grep -n` and read line ranges. Never a whole
doc.

## Keep the session short

A step re-reads everything read so far, so cost is steps times context. Step 2's builders took 53
to 201 steps; the long ones cost four times the short ones.
- Put commands that do not depend on each other into one step. Read several files at once.
- Send long output to your scratch folder and read only the lines you need (`| tail -20`).
- Wait with one blocking command. Never poll.
- Aim for 60 to 90 steps. Past 130, finish what works, write the handoff, say what is left.

## What step 2's sweeps, review and walks found, so that this step does not repeat it

Screens
1. Every line on screen tells the present state. When another control changes it, the old line goes.
2. "Not now" is never the only way on. The thing to tap looks like a button with a verb; the filled
   "chosen" look comes only after the tap. A dangerous button looks dangerous.
3. `role="status"` and `role="alert"` each have their own element, always in the page, never
   `display: none`, so a screen reader announces the line.
4. After add, delete, cancel and close, focus goes to the next row, the heading or the button that
   opened the part, never to the body.
5. X, Escape, the backdrop and the phone's Back each close a sheet and stay on the page. One history
   entry, removed on close.
6. Every write has a line for: signed out, blocked, over the limit (with when), no network. Each has
   a test. A double tap sends once.
7. A crafted address (`?do=`, `#join=`) never makes a screen say something false or open a form that
   cannot work. It is read once and removed from the address, on every screen and for everybody.
8. A lazy part that does not load shows one line and a way to try again.
9. Numbers go through `formatCount`, times through `src/lib/format`, in the page's digits.
10. One word list: আমার পাতা / My page, ইমেইল, সবশেষ, ঠিক, ঢুকুন; Facebook and DeshMap in Latin
    letters. The words of SPEC §5 are copied exactly. A word that also shows with the switch off is
    not reworded: add a key.
11. A button's 44 px is measured after the sheet's animation has ended. Text has a contrast of 4.5:1.
12. A toast goes after about 6 seconds and never lies over a heading.
13. The camera and the position watch stop when their part closes, the tab is hidden or the member
    signs out, in every tab.

Server
14. Two things that must agree are written in one transaction, under one lock.
15. A setting that is passed in is the one used: `env` given without the name means "not set", never
    `process.env` (pull request #37).
16. An answer holds no more than the screen needs: no account id, no coordinate, no reporter. Nor does
    an error or a log line: Postgres tells a refused row whole, so a write that holds a member's words,
    account or position runs in `quietly` (`src/lib/db/quietly.ts`), as `createPost` does.
    The phone keeps the pages it has seen for reading offline (`public/sw.js`), and a phone is often shared. So
    **no page holds the reader's name**; it says that they are a member, a page with "Post" by their tag
    (`drawnFor`, so that whose a photo is is known without a connection too), and a sheet asks for the name when it
    opens. `mine` and `liked` may stand in a page: signing out empties what was kept. What nobody but the
    reader may see (a hidden post, as its author sees it) carries `data-dm-private`: that page is not kept.
    When a photo was taken is told to nobody but the moderator, as its spot is.
    The answers of `/api/feed` and `/api/stories` are kept too, and signing out does not empty them: nothing of
    a post goes into those two.
17. Every read of a post, a comment or a photo goes through `src/lib/posts/visible.ts`.
18. Two transactions that lock the same rows take them in the same order; the tally is raised last.

Tests
19. Tests come first and are seen to fail. A test that cannot fail is worse than none.
20. Use names of your own (`e2e…`), `@example.com`, addresses from `203.0.113.0/24` or
    `198.51.100.0/24`, and pages of your own. Other sessions share the scratch database: clean up
    only your own rows, and never assert an exact total of something shared (`app.post_tally`, a
    country's feed).
21. If you change a screen or an address that an earlier card of this step tests, run that card's
    specs too and bring them up to date in the same commit.
22. Each spec with a screen runs in Bangla and English at 360×740. One that seeds in `beforeAll` returns early
    there for a project it skips: Playwright runs `beforeAll` in the skipped desktop project too.
23. `cleanPosts({ accounts })` does not find a post that has no account any more: give it that post's id.

## Rules for every card

- Everything new is behind `postsLive()`; with the switch off nothing changes (C70):
  `e2e/net3-off.spec.ts` stays green, unchanged.
- PLAN §6, "Every card", holds for you: words in both languages, 360 px, 44 px, lazy parts, nothing
  new in the first JavaScript of `/`, same-origin and limited writes, text only as text, paged and
  sealed lists.
- A member's name and words stand in an element with the class `own-words` (`globals.css`), wherever they are
  drawn: letters piled up or a word without an end stay inside their own box.
- Add your words, screens and addresses under the marker of your card in the shared files
  (`src/lib/i18n/messages/*/{posts,compose,asks,postrules}.ts`, `e2e/net3-layout.spec.ts`,
  `e2e/net3-requests.spec.ts`), so that cards side by side do not meet.
- No new dependency. Check a library's current documentation (Context7) before using an API you are
  not certain of.
- Do not run the whole e2e suite or a production build unless your card says so. Stop your dev
  server and browser as soon as a run ends.
- Work only in your own worktree. Never merge, never push to `main`, never touch another worktree.
- Commit in small steps and push after each. Before each push, look through your diff for private
  persons' names, real numbers, real positions and secrets: the repository is public.

## The handoff

`docs/handoff/<number>-net3-c<card>.md`, at most 60 lines: what was built; each check and the test
that proves it; every decision you took that the plan did not; what you did not do; names the next
cards use (function, file, one line each); what the reviewer should try first.
