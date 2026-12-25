# Card 1 — Data, switch, settings, words

Read [00-build](00-build.md) first. Alone in its wave: every later card stands on this one.

**Goal.** The part 1 schema, the switch, the settings, the one visibility rule, the test helpers, and
the spec files every later card adds to. No route, no screen.

**Checks:** C69 and C70 (the frame that every card fills).

**Read:** PLAN §2 a, b, o, p, t; §3 (`170_posts.sql`); §4 (the addresses, the constants, "Words"); §5;
§6 "Card 1" and the files it lists under Read.

**Touch:** the files PLAN "Card 1" lists, and the two test lists named under Mind.

**Tests first:** those PLAN "Card 1" names, and the ones under Mind.

**Mind**
- **No `comment_count` column.** A comment can stop being shown by the clock with no write at all, so
  a stored count would lie. Comments are counted at read time through `commentShownWhere`.
  `like_count` and `photo_count` stay.
- **Files follow rows.** An `after delete` trigger on `app.post_photo` puts `stored_name` and
  `clear_name` into `app.photo_trash`, so no path that deletes a photo (its post, its member's choice,
  the 30 days, a blur) can leave a picture on the disk. Tested: delete the post, both names are there.
  Migration 300 has the repo's first trigger.
- Ids are checked in the table: 22 characters of base64url for posts, photos and comments; `page_id`
  by kind, as the follow tables check theirs (migrations 110, 160).
- `app.post_tally`: the day is the day in Dhaka. `tally(tx, what)` is one upsert, and its comment says
  that it is called last in the transaction.
- `shownWhere(alias)` takes a fixed alias from code, never input. `visible.test.ts` (unit, static):
  every file under `src` and `worker` that reads `app.post`, `app.post_comment` or `app.post_photo`
  uses the fragment or stands in a short list of exceptions with its reason.
- Account deletion and the legal facts keep lists of the tables that name an account
  (`src/lib/auth/delete.int.test.ts`, `src/lib/legal/facts.ts` and its test). Add the new tables there
  as the foreign keys treat them. Card 32 builds the member's choice. Not one word of Terms or Privacy
  changes with the switch off (`src/app/privacy/content.test.ts` passes unchanged).
- `playwright.config.ts`: `E2E_NET3=1` runs `net3-(?!off)*.spec.ts` with step 2's server settings, the
  three switches on, and the fake camera; it refuses a `DATABASE_URL` whose database is `deshmap`, in
  one line that names `scripts/x4-scratch-db.sh`. Every other run forces `DESHMAP_NET_POSTS` off,
  unless `E2E_POSTS=on` is given (then the specs of steps 1 and 2 run with posts on: the gates need it).
- `net3-off.spec.ts` runs in the normal suite **and** with `E2E_NET2=1`: steps 1 and 2 on, posts off, is
  what the live preview shows until the walk.
- `src/lib/posts/testing.ts` refuses a database named `deshmap` too. `seedPost` can make every state,
  a due clock, a gone record id, photos with no file, and a post with no member.
- The shared lists and the four word files carry one marker comment for each later card, in card
  order, at least one line apart (`// — card 5: the post card and the pages —`).
- You may edit 170 while it is only in the scratch databases; your launch message says how to reset
  them. Say in the handoff when it is final.

**Done means:** the tests above pass; `pnpm typecheck`, `pnpm lint` and `pnpm test` pass; the
integration tests under `src/lib/posts`, `src/lib/auth` and `src/lib/legal` pass; `net3-off` passes in
both runs; the handoff lists every table, function and helper with one line each.

**Yours:** branch `net3-c1-data-switch` (from `net3-step`) · worktree `.claude/worktrees/net3-c1` ·
port 3251 · handoff `docs/handoff/101-net3-c1.md`.
