# 74 — Network step 1, card C5: the first page from the server, and a Feed button on wide screens

Checks A14 and A25 (docs/specs/network-1-pages-feed/SPEC.md). A1 and A24 still hold. Branch
`net1-c5-first-page`, built on C1–C4 (9176255). There are no migrations, nothing is deployed, and no
settings were changed.

## What changed

- `src/app/page.tsx`: with the switch on and `?pane=stories`, the page asks `getNowPage(place,
  {reach})` itself. That is the same call `/api/now` makes, with NowView's default reach
  (`defaultReach(reachOptions(tier))`). The page renders `NowFirst` and hands HomeShell both the
  HTML (`feedFirst`) and the data (`nowFirst = {url: nowUrl(...), page}`). The rail is told the
  current pane (`current`, switch on only), so without scripts it shows ফিড as selected. The
  sheet's header gets a Feed link (`data-testid="sheet-feed-link"`, `hidden lg:inline-flex`, href
  `paneHref(here,'stories')`, GalleryVerticalEnd icon like the rail, outline pill). It is wrapped
  around the header in page.tsx, so HomeSheet.tsx did not change. With the switch off, nothing new
  is rendered.
- `src/components/now/NowFirst.tsx` (new, a server component): its own `.dm-panes[data-pane=stories]`
  frame with the feed's tabs, NowView's header, the reach row, the list (events and closed folds),
  the thin, wider and fallback lines, and the foot. Story links are plain `<a href="/s/<rid>">`, and
  Back is a link to the map's address. Follow and Share are HomeSheetLazy's lazy buttons. There is
  no client import.
- `HomeShell.tsx`: renders `{firstUp && feedFirst}` right after `<Panes/>`, so it is drawn over
  Panes' still-empty feed pane. It passes `first={nowFirst}` and `onFirstGone` to Panes. That is
  about ten lines.
- `Panes.tsx`: the FeedPane loader wraps the component (`FeedPaneShown`). Its layout effect calls
  `onShown` in the commit that first puts FeedPane on screen, which copies the copy's scroll to the
  live list, moves the focus if the copy had it, and calls `onFirstGone`. HomeShell then drops the
  copy in that same commit, so no frame shows both copies or neither. Choosing another pane also
  drops it. Panes passes `first` to FeedPane. The click takeover also takes
  `a[data-pane-link][data-pane]`, which covers the Feed button (it opens the dialog in place) and
  the copy's Back.
- `FeedPane.tsx` and `NowView.tsx` did not change: C3 had already made `first` final. NowView
  starts `ready` from it and asks for nothing (the spec checks that no `/api/now` request is made).

## Outside the touch list, and why

- `src/app/globals.css`: two rules at ≥1024 px. While the copy sits over Panes' own pane, the dim
  and the shadow are drawn once, not twice: `.dm-panes ~ .dm-panes[data-now-first]`.
- `e2e/net1-off.spec.ts`: one test. With the switch off there is no copy in `/?…&pane=stories` and
  no Feed button. The file's own header asks every card to keep it green.

## How the two copies are kept alike

NowItemCard, NowFold, ReachRow's `chipClass`, NowView and FeedPane are client modules. A server
component cannot call into them. NowItemCard is also C6's to change (its spacing). So NowFirst
copies their markup class for class, and shares only the server-safe pieces: workHeadline,
cardTitleLine, storyPath, WORK_TYPE_ICONS, Money, PrecisionBadge, stageVar, buttonClass, cn and
formatDate. The guard is `e2e/net1-first.spec.ts` "scripts on". It checks that the first three
items sit at the same pixel tops in the no-script copy and in the live list, and that the frames
just before and after the hand-over agree. **At the C6 merge:** if C6 changes NowItemCard's or
NowView's spacing, make the same change in NowFirst.tsx. That test fails until it is done.

## Checks and how known

- A25: with scripts off, at 360×740 in bn and en, `/?place=U-166&pane=stories` shows the items as
  links to `/s/<rid>`. The record ids are in the same order as `/api/now?place=U-166&reach=upazila`.
  A tap opens the story. Spec, phone, both languages.
- A14: with scripts on, the spec samples every animation frame from the first paint. There is never
  a frame with both copies, never an empty frame after the first item appears, and the hand-over
  frames agree. The first item stays at one top once the fonts are in (259 px). No `/api/now`
  request is made. Passes on dev and on `next start`.
- Wide (1440): the Feed button is visible. A click opens `#pane-stories` as a dialog, the address
  gets `pane=stories`, the page does not reload, and Esc closes it. On a phone the button is in the
  HTML but hidden.
- A24: `net1-off.spec.ts` and `panes-stories.spec.ts` pass with the switch off (39 passed, 27
  skipped). `net1-feed.spec.ts` (C3) passes with it on.
- Budget, production build (`pnpm build` + `next start`, counted like map-budget.spec): `/` 169.1 KB,
  `/?place=U-166&pane=stories` 169.1 KB (11 files each). Why there are no new bytes on `/`:
  NowFirst is server-only, and HomeShell and Panes gain only a state, two props and a callback.
  The feed address preloads the Follow and Share chunks (`<link rel=preload>`, not counted, as on
  any place's sheet). HTML of `/?place=U-166&pane=stories` is 47.2 KB gzip against 34.0 KB without
  the pane: the copy and its data in the RSC payload.

## Not done, or worth knowing

- The page's web fonts arrive after the first paint. Until then the copy's heading sits one line
  shorter in the fallback font, and the list moves down 34 px when the fonts load (225 → 259 px).
  The same move happens to every text on the map route, the sheet included, and it is not part of
  the hand-over. The spec checks the position from the moment the fonts are in, and checks the
  hand-over frames on their own.
- Without scripts, the copy's tabs, reach chips, Following chip, "See the works" on a fold, and
  Show more / Older are dead buttons. Only the story links, Back and the rail work. SPEC A25 asks
  for the items as links. Making the chips work without scripts would need `?reach=` on the server.
- In the short window before the feed's code arrives, a sideways swipe on the copy moves Panes'
  empty pane under it, not the copy. It lands on the map, and the copy goes then.
- C6's Suggestions shows above the list when nothing is followed. If it renders anything on its
  first frame, or later, the list moves down by its height after the hand-over. The copy does not
  draw it. C6 should reserve its height or show it below the first items, or NowFirst should copy
  its box.
- I did not look at the ≥1024 px hand-over frame by frame. The double-dim rule is CSS only.

## For the reviewer, first

1. Run `e2e/net1-first.spec.ts` "scripts on" on the phone, and read the "frames where something
   changed" line.
2. Diff NowFirst.tsx against NowItemCard.tsx and NowView.tsx class lists.
3. On a wide screen with scripts throttled, open `/?place=U-166&pane=stories` and press Esc or
   click Back while the copy is still up.
