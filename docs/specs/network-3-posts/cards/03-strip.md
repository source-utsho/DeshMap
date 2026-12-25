# Card 3 — The strip

Read [00-build](00-build.md) first. Size S. Beside cards 2 and 4; stands on cards 1 and 3a.

**Goal.** Under every post, "In the record: …": the one line of facts of the post's page, as that page's
header gives it today, and the stage of the day of the post when it has changed since.

**Checks:** C22, C50.

**Read:** PLAN §2 e and §6 "Card 3"; handoffs `101-net3-c1` and `103a-net3-c3a-page-facts`;
`src/components/page/facts.tsx`; `src/lib/data/card.ts` `loadCardsAligned`; how `getPlace`, `getOffice` and
`getFirm` read the fields the headers show; `stageChipLabel` in `src/lib/i18n/glossary.ts`; SPEC §5, the strip.

**Touch:** new `src/lib/posts/strip.ts` with unit and integration tests; new
`src/components/posts/RecordStrip.tsx` with a test; under your marker: the `Strip` type in
`src/lib/posts/types.ts`, and the `posts` words; `src/components/page/PageHeader.tsx` (its own `NextFact`,
which nothing uses since card 3a: delete it).

**What to make**
- `stripsOf(posts, { lang, t, now })`: the strip of each post, worded for one reader. One query for each
  kind of page, however many posts.
- `Strip`: the page's address, and by kind: a work's stage, stale plan, work type and the stage of the
  day when it differs; a place's "where" and population; an office's organisation and district (plain
  text); a firm's address. Null when the page is no longer in the data (C30).
- `RecordStrip`: a plain component (no hook, `t` and `lang` as props), because the server and the phone's
  feed both draw it. The whole strip is one link to the page, so nothing inside it is a link.

**Mind**
- The plan names `placesNow`, `officesNow` and `firmsNow` for this. They do not hold the header's facts
  (no parent, population, organisation, district or address). Read the header's own columns in
  batches here, and word them with 3a's functions.
- `FirmFacts` is a `<p>`, and a district's name is a link unless `plain` is given: inside the strip's own link
  neither a paragraph in a paragraph nor a link in a link may stand.
- "That day" compares the stage only. A plan that has gone stale since is not a change of stage.
- A page with no facts (a firm with no address): the strip names the page. It never ends at the colon.
- A place that was replaced gives its successor's facts, as its page does.
- **Nothing of elections (C50):** a unit test holds the list of columns the strip reads. It fails on a
  column no header shows, and on `union_reps`, `mps` or anything of an election.

**Tests first:** those of the PLAN block (the strip's words equal the header's, compared with the header
itself for a sample page of each kind, in both languages); twenty posts of mixed kinds cost at most one
query a kind; a gone record; the two empty cases; a replaced place.

**Done means:** the unit and integration tests under `src/lib/posts` and `src/components/posts` pass;
`net3-off` passes; `pnpm typecheck`, `pnpm lint` and `pnpm test` pass. No screen shows the strip yet: card 5
puts it on the post.

**Yours:** branch `net3-c3-strip` · worktree `.claude/worktrees/net3-c3` · port 3253 · handoff
`docs/handoff/103-net3-c3-strip.md`.
