# Card 3a — The shared page facts

Read [00-build](00-build.md) first. Size S. Runs beside card 1: it needs nothing from it.

**Goal.** One place makes a page's line of facts, and the four page headers use it. Nobody sees a
difference. Card 3 then shows the same line under every post.

**Checks:** none of its own. It carries C22: the strip shows what the page's header shows.

**Read:** PLAN §2 e and §6 "Card 3"; `src/components/page/PageHeader.tsx`;
`src/components/place/PlaceHeader.tsx`; the header part of `src/app/w/[recordId]/page.tsx` (lines 140
to 210), `src/app/office/[officeId]/page.tsx` and `src/app/firm/[firmId]/page.tsx` (44 to 110);
`src/components/ui/StageChip.tsx`; `src/components/admin/SignupCounts.test.ts` (a component drawn in a
unit test: they are `*.test.ts`, in node).

**Touch:** new `src/components/page/facts.tsx` and `facts.test.ts`; the three page files;
`PlaceHeader.tsx`. Nothing else.

**What to make**
- `WorkFacts`, `PlaceFacts`, `OfficeFacts`, `FirmFacts`: plain components, with no hook, no `getT()` and
  no server-only import. The server draws them in the headers; the phone will draw them in the feed.
- They are given finished words. Small pure functions beside them make the words from `lang` and `t`
  (for a place: where it is, and its population). The words of places, offices and firms are not sent
  to the phone, so a strip will be worded on the server and only laid out on the phone.
- The office's district is a link in the header. The strip is itself one link, and a link may not
  stand inside another: `OfficeFacts` can also show the district as plain text.
- Only the branch with the pages switch on uses them. The old title blocks stay as they are.

**Mind**
- `PageHeader` draws the box of facts when `facts` is truthy, and an element that draws nothing is
  truthy. Keep the condition where the element is made: an office with no organisation and no
  district has no box today, and neither has a firm with no address.
- **Not a byte on screen changes**, in both languages, with `DESHMAP_NET_PAGES_FEED` on and off.
  Before the first edit save the HTML of these pages from a dev server: work `C-852809`; places `BD`,
  one division, district, upazila and union; office `3280778205441099`; firm `1024107`; and, if the
  data has them, an office with no organisation or no district and a firm with no address. Fetch them
  again at the end and compare. Leave `<script>` elements out (in dev they carry file lines) and
  whatever differs between two requests of the same code: fetch twice before you start to find it.
  The script stays in your scratch folder.

**Tests first:** `facts.test.ts` — a place under a parent, one under the country, and the country;
population given, 0 and missing; an office with both facts, one and none, linked and plain; a firm with
and without an address; a work with a stale plan, a council's stale plan and none; in Bangla and
English. `e2e/net1-pages.spec.ts` (`E2E_NET1=1`) and `e2e/net1-off.spec.ts` pass unchanged.

**Done means:** the comparison is empty in all four cases and the handoff says for which pages; the
tests above pass; `pnpm typecheck`, `pnpm lint` and `pnpm test` pass.

**Yours:** branch `net3-c3a-page-facts` (from `net3-step`) · worktree `.claude/worktrees/net3-c3a` · port
3253 · handoff `docs/handoff/103a-net3-c3a-page-facts.md`.
