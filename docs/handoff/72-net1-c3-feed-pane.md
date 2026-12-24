# 72 — Network step 1, card C3: the feed pane

Checks A1, A2, A4, A6, A8, A9, A10, A11 and A12 (docs/specs/network-1-pages-feed/SPEC.md). A24 still
holds: with the switch off, nothing changes. Branch `net1-c3-feed-pane`, built on C1 and C2
(8632f5d). There are no migrations, nothing is deployed, and no settings were changed.

## What changed

- `src/app/page.tsx` reads `netPagesFeed()`. When it is on, the rail's first pane is labelled
  ফিড / Feed (`now.rail`) and HomeShell gets `network`. HomeShell passes it on to Panes.
- `Panes.tsx` loads `FeedPane` lazily (`dynamic(partOr(...), { ssr: false })`) only when `network`
  is set. Otherwise it renders StoriesPane exactly as before. The section is named through
  `aria-labelledby="feed-pane-label"` (FeedPane's sr-only label). The id is repeated as a constant
  in Panes, so that Panes does not import FeedPane's code.
- `src/components/now/`:
  - `FeedPane`: two tabs, এখন / Now first, then সব কাজ / All works. All works is StoriesPane
    unchanged; it mounts the first time it is chosen and stays mounted. FeedPane brings the `now`
    words with it through its own I18nProvider. `now` is not in CLIENT_NAMESPACES.
  - `NowView`: the heading, the reach row and the Following chip, then the list. Loading shows
    skeletons; an error shows Retry. It also covers Show more, then Older (to 180 days, with its
    heading), the thin line with the wider-reach button, and the fallback items when the place has
    none. Following with nothing followed shows "Pages to follow".
  - `NowItemCard`: one event, as the SPEC §5 sentence.
  - `NowFold`: one office's day. It opens in place.
  - `ReachRow`
  - `Suggestions`: a stub that renders nothing. C6 fills it. NowView already places it at the top
    when nothing is followed, or after the second item.
- `src/lib/now/follow-mark.ts` (with a test): marks "You follow" on the device.
- `src/lib/now/client.ts`: the requests, and which reaches a place offers. A division is offered as
  "জেলা / District", following the server's resolveTarget.
- bn and en `now.ts`, registered in `messages/index.ts`.

## Outside the touch list

- `src/lib/i18n/messages/types.ts`: `'now'` added to NAMESPACES, which the namespace types need.
- `src/lib/now/client.test.ts` and `words.test.ts`: rule and word tests that sit beside the code.

## For the next cards

- FeedPane's props are `{view, first?, active, onOpen, onClose}`. `first` (`NowFirstData {url, page}`)
  is accepted now for C5, and it is used when its `url` equals the first query's.
- In All works the top safe-area padding is applied twice: once by the tab row and once by
  StoriesPane's own header. This only shows on notched phones. StoriesPane is out of bounds for C3.

## Tests

- `pnpm vitest run src/lib/now/ src/lib/i18n/index.test.ts`: 64 pass, 1 fails. The failure is
  `follow.news.both` (`'{tenders}, {contracts}'` has no Bangla letters). It comes from C2's 3bff762,
  is not from this card, and is not fixed here.
- `pnpm typecheck` passes.
- `E2E_NET1=1 E2E_PORT=3243 pnpm test:e2e e2e/net1-feed.spec.ts`: 8 pass on phone. Desktop is
  skipped by the spec.
- Switch off, `e2e/net1-off.spec.ts` and `e2e/panes-stories.spec.ts`: 37 pass. This needs
  `DESHMAP_ORIGIN=http://127.0.0.1:<port>` exported; otherwise the work page's POST server action
  gets a 403 from the origin check, and 8 stories tests fail on console errors.
- map-budget was not run because the box is shared. FeedPane is imported only lazily, but the
  0.9 KB budget on `/` has not been measured.
