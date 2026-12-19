# 47 — Card 1b: the road you are on, and the works that name it

Branch `road-snap` from `road-named-links` (card 1a, docs/handoff/46-road-named.md). The photo flow
says which LGED road the phone is on and lists the works whose title names that road. No gate is
opened, nothing was written to the live `deshmap` database, no deploy. While `road_named` is closed
(it is) the flow shows the road's name only; the works list appears when the gate opens.

## What was built

- **Route** `GET /api/roads/12/<x>/<y>` (`src/app/api/roads/[z]/[x]/[y]/route.ts`): zoom 12 only,
  bucket `roads:ip` 300 / 600 s; it reads the gate once and caches `max-age=300` while links are sent
  (closing the gate in a hurry takes effect within five minutes), `max-age=3600` while not
  (`roadsCacheControl`; `private` while the preview key is set),
  503 + `retry-after: 30` on a database error. Apart from `/api/near`, so a failure here cannot break
  the near list.
- **Data** (`src/lib/data/capture.ts`): `roadTile(x, y)` (pub.road lines clipped to the tile with
  `st_clipbybox2d`, simplified 0.00005° ≈ 5 m, 5 decimals, at most 1,500 roads); `roadLinks(codes)`;
  `roadNamedOpen()`. Links are fetched only when the gate is open, and `to_regclass('pub.work_road')`
  makes them empty when the table is not built.
- **Which work goes under which road** (`roadLinks`): `basis = 'named'` only; a work is listed under the
  road its title matches by the **most ends, when that road is unique** (ties: under none). Not
  `n_roads = 1`: `n_roads` counts the `mapped` links too (1,321 of 30,866 named links differ), and a
  work naming one road by 3 ends and a sibling by 2 belongs to the first. Then: any stage but cancelled
  (FIND_IT_ORDER, open tenders only before their closing day), no pin or line (`best_precision > 2`,
  those are in the near list already), not a purchase; FIND_IT_ORDER then newest (`sort_date`), up to
  `ROAD_LINKS_MAX` 8 per road with the total.
- **On the phone** (`src/components/capture/road-snap.ts`, pure): `joinRoads` (a road's parts from
  every tile under one code), `snapToRoad(fix, roads)` (on a road within `THIS_ROAD_M` 30 m + accuracy,
  accuracy counted 0–`GPS_LIST_M` 50 m; a junction is every road within nearest + max(10 m, accuracy),
  at most 3, nearest first), `roadWorks(roads, skip)` (merged, each work once, skips the near list and
  the chosen work, FIND_IT_ORDER then newest, 5 shown with the total).
- **Fetch**: `nearRoads(at)` in `near.ts`, the same 3×3 block as `nearWorks`. The camera's shutter calls
  it beside `nearWorks` (only when it has a good fix: `shotFix` is null past ± 50 m); the flow calls it
  itself when it has a fix of ± 50 m or better and no roads yet (after "অবস্থান নিন" on `/capture`).
- **The flow** (`CaptureFlow.tsx`): under the near list, "আপনি এই সড়কে আছেন" + the LGED name (English,
  `lang="en"`) + "এলজিইডির সড়ক মানচিত্র থেকে"; then "যে কাজের নামে এই সড়ক আছে": buttons with headline,
  stage chip and month; "সব মিলিয়ে Nটি: বাকিগুলো নিচে খুঁজে নিন।" when some are not on the screen (a total,
  the chosen work included: one chosen by search past the server's 8 a road cannot be subtracted); one line on why they are listed.
  Nothing is pre-chosen; a chosen road work has no sites, so "এখানেই পিন দিন" follows. "No work within
  300 m" shows only when there are no road works either. `onRoad` (the snapped roads) is kept in the
  flow for card 3; nothing about the road is sent.
- Words in `capture` (`road.*`, bn and en). Docs: DESIGN "Capture and Find it", SPEC §8, ARCHITECTURE
  (capture paragraph, buckets `near:ip` and `roads:ip`).

## Numbers

Road tiles on live pub (no links: the gate is closed). Worst tile by roads, 12/3067/1781: **312 roads,
76,901 bytes, 17,867 gzipped**, 37 ms. Next: 3077/1772 (276 roads, 64,218 / 14,575 gz), 3065/1779
(274, 64,059 / 14,269). Patgram 3061/1736: 37 roads, 11,222 / 3,089 gz. A photo asks for nine tiles,
so the worst block is around 100-150 KB gzipped; cached an hour (five minutes while links are sent).

Links, measured by hand on `deshmap_c1a` (pub_next.work_road): 3067/1781 adds 64 links on 37 roads,
11,756 bytes before gzip; Patgram 3061/1736: 22 links on 9 roads, 4,354 bytes.

## Tests

- Unit `road-snap.test.ts` (14): the 30 m + accuracy boundary, accuracy capped at 50 and floored at 0,
  a parallel road 40 m away, a parallel road within the accuracy, a junction (3 of 5), a multi-part
  road, a cross-tile join, no roads / no position; `roadWorks` order, cap and total, skip and dedupe.
- Integration `capture.int.test.ts` (+7): the Patgram tile (roads unique, every point inside the tile),
  no links while the gate is closed, `links: true` with or without `pub.work_road`; `roadLinks` on
  throwaway `pub` tables in `deshmap_test` inside a rolled-back transaction (best-road rule, tie,
  drawn / cancelled / purchase / closed tender / mapped left out, order, cap 8, total 10), the table
  missing, the gate closed.
- E2E: `capture.spec.ts` "On an LGED road" (phone; the real road tile with links added by
  `page.route`, since the gate is closed: name, list, order, "সব মিলিয়ে ৯টি" before and after choosing, nothing pre-chosen, choosing one
  shows "এখানেই পিন দিন", nine road tiles by number, no position in any request); `camera.spec.ts`: no
  road tile before the shutter, the shutter's nine road tiles around the phone's tile, none on a rough
  position.

## Before / when opening the gate `road_named`

- **Measure the worst tile again with links on.** Up to 1,500 roads × 8 links a tile; the hand
  measure above (11,756 bytes on the worst tile) was on scratch, not live.
- **Run `roadTile(3061, 1736, { links: true })` on live after tonight's rebuild** (pub.work_road lands
  at 07:10, 20 Dec): the integration test "with links asked for" passes without checking anything
  while the table is absent.
- **The "on a road" radius is wide on a rough fix:** 30 m + accuracy, so 80 m at ± 50 m. Tune
  `THIS_ROAD_M` (or count less of the accuracy), or soften "আপনি এই সড়কে আছেন" on the preview (for
  example "কাছের সড়ক") when the fix is rough.

## Not done / for later

- The gate `road_named` stays closed (its eval is its own card). Until then live shows the road's name
  without works.
- The road is not sent with a photo; card 3 asks about the road itself, from `onRoad`.
- `type` (LGED road type) is sent but not shown.
