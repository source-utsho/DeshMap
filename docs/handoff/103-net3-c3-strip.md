# 103: Network step 3, card 3: the strip "In the record: …"

Branch `net3-c3-strip`, from `net3-step`. Card: `docs/specs/network-3-posts/cards/03-strip.md`.

The line of facts under every post, for all four kinds of page, in Bangla and English. **No screen shows
it yet**: card 5a puts it on the post. The unused `NextFact` in `PageHeader.tsx` is deleted.

## Names the next cards use

- `stripsOf(posts, { lang, t, now? })` in `src/lib/posts/strip.ts` (server): `(Strip | null)[]`, in the order of the posts.
- `StripPost` (same file): what it needs of a post: `{ page, stageThen, planStaleThen }`.
- `Strip` in `src/lib/posts/types.ts`: finished words and an address, plain JSON, so it can go to the phone.
- `RecordStrip({ strip, lang, t })` in `src/components/posts/RecordStrip.tsx`; test id `record-strip`, `data-kind`.

## What cards 5a, 12 and 13 must know

- **`PostView` (card 4) does not carry `stage_then` and `plan_stale_then`.** Without them no strip can say "that
  day". `postItems` needs both; two more fields in card 4's read would do it.
- `null` means the page has left the data. Draw no strip; the sentence that says so (C30) is not made here.
- `RecordStrip` is itself a link and holds a `<p>` for a firm: never put it inside a link or a `<p>`.
- On the phone, its `t` needs the words of the namespace `posts`.
- It imports `next/link`, a client component of Next. Card 5a says `PostCard` imports none, because of the
  size of `/`. `HomeSheet` on `/` imports it already, so I expect no extra weight. I have not measured it.

## Checks and the tests that prove them

- **C22** `strip.int.test.ts` opens the four real page functions and compares the strip with the facts they
  hand to their header: 23 pages, each looked up by what is special about it, in both languages. Also there:
  the strip's address opens that page without a redirect; up to 300 works have the stage their card has;
  every stage as "that day"; twenty mixed posts cost four queries.
- **C22, the drawing** `RecordStrip.test.ts`: the exact words of 11 strips in both languages, one link, no hook.
- **C30** a work, place, office and firm that are not in the data give `null`, and their pages answer 404.
- **C50** `strip.test.ts` compares its list of columns with the queries themselves, both ways, and refuses
  any name to do with elections.
- I broke the code in 17 ways, one at a time; a test failed each time.
- After the merge of `net3-step`: `pnpm test` 1974 passed; integration tests of `src/lib/posts` 61 passed; `net3-off`
  14 passed, 4 skipped by its own rules (`E2E_NET2=1`: 15 and 3); `pnpm typecheck` and `pnpm lint` clean.

## Decisions the plan did not make

- **A work is not read through `loadCardsAligned`.** That takes work ids and a post keeps a record id, so it would
  cost a second query, and it reads value, firm and office, which no header shows. The strip reads eight columns
  and gives them to `toCard`, the same rule. A test compares the two.
- The words "সেদিন: {stage}" / "that day: {stage}" are the plan's. They are not in SPEC §5, so the owner has not seen them there.
- "That day" compares the stage on the chip. So a tender that closed by its date alone says "that day: Tender open".
- A post keeps only that its plan was old. Which words the chip had ("no tender seen" or "no later news") is
  read from the record id the post names.
- An office or a firm whose header has no fact has its own kind of strip, `name`.

## Not done, or doubtful

- No e2e spec, as no screen has a strip. I drew 18 strips on a throwaway page (not committed) and looked at them in
  both languages, at 360 px (light and dark) and 900 px (light): all readable, no sideways scroll.
- A long address is shown whole, as in the header: the longest I saw takes 8 lines at 360 px. Card 5a may want to shorten it.
- In the light theme the chip "Tender closed" has almost the colour of the strip. Its icon and words stay clear.
- `RecordStrip` changes three boxes of the header's parts by class (`[&>.flex]` and two more). If `facts.tsx` changes
  those classes, the strip's line breaks change and no test says so.

## For the reviewer: try first
A replaced place, a firm with no address, and a post that names a work by a record that is not its main one.
