# 64 — Card ND1: no data giveaway

Owner, 24 Dec 2026: "NO ONE SHOULD GET DATAS FROM US, THEY SHOULDN'T BE ABLE TO SCRAP/COLLECT DATA
FROM US." No open files, no open data, no bulk download, no public API. The map still shows works to
people, one place or one record at a time. Branch `nd1-no-data-giveaway`. No migration, no database
change; nothing deployed by this card.

## What went

- `/api/v1/**` (the public JSON API and OCDS releases), `/data/download`, `src/lib/ocds`,
  `scripts/export-ocds.ts`, `pnpm export:ocds` and its step in `etl/refresh.sh`, `e2e/api-v1.spec.ts`.
- `deploy/release.sh` smoke-tests `/` and `/search?q=gazipur` instead of `/api/v1/works`.
- `/data` is now "Where this information comes from" (তথ্য কোথা থেকে আসে): the 21 sources, each
  with the credit it requires (OpenStreetMap's ODbL notice, COD-AB's CC BY-IGO, Protomaps, the
  fonts …), how often each is refreshed, how precise the locations are, the known limits, and that
  the compilation is not offered for reuse. No API guide, no download, no CC BY 4.0.
- `/about`, `/terms` ("data"), `/privacy` say the same in bn and en. `LEGAL_CHECKED_ON` is 24 Dec.
- The R1 record checks that asked `/api/v1/works/{id}` now ask `getWork` in
  `src/lib/data/other-sources.int.test.ts` (read-only, live `pub`).

## What was locked

- Every GET, HEAD or OPTIONS under `/api/`, except `/api/health` and `/api/card/`, answers 403
  problem JSON in `src/proxy.ts` unless it comes from a DeshMap page: `Sec-Fetch-Site: same-origin`,
  or, when the browser sends none, an Origin or Referer of the site's own origin
  (`isOwnPageRequest`, `src/lib/http`, unit-tested). No CORS anywhere.
- **`/api/card/` is left open on purpose**: WhatsApp, Facebook and the like fetch a shared link's
  picture with no page behind them, so a check would break link previews. It is one PNG of one
  record, rate-limited (`card:ip` 60). Say if the owner wants it closed too.
- Data answers are `Cache-Control: private` (never in a shared cache). Offline mode is unchanged:
  the service worker's Cache API ignores `Cache-Control`.
- Lists are capped: feed 20 a page, 10 pages per place, firm or office (5 for the whole country);
  search 5 pages of works; Find it 4. The cursor is sealed (HMAC with `DESHMAP_SESSION_KEY`, with its
  depth). A cursor from before the release, or forged, ends the list (the visitor sees "the list
  stops here" and can reload).
- `/robots.txt` (`src/app/robots.ts`): `Disallow: /api/`, `Allow: /api/card/`. Pages stay indexable.
  While the preview gate is on, `/robots.txt` answers 404 like every other path.

## The new limits (per IP, per 10 minutes)

| bucket | routes | before | now | why |
|---|---|---|---|---|
| `feed:ip` | `/api/feed`, `/api/stories` | 600 | 200 | a scroll asks a page every few seconds |
| `search:ip` | `/api/search` | 1,800 | 600 | each keystroke is a request |
| `near:ip` | `/api/near` | 600 | 180 | 9 tiles a photo: 20 photos in 10 minutes |
| `roads:ip` | `/api/roads` | 300 | 180 | the same 3×3 block as near |
| `tiles:ip` | `/api/tiles/*` | 6,000 | 2,400 | a map move asks 10–30 tiles |
| `cards:ip` | camera view tiles | (tiles) | 180 | zoom 12 only, a few a minute |
| `outline:ip` | `/api/tiles/outline/*` | (tiles) | 300 | one per place opened |

**Risk:** many phones in Bangladesh share one address (carrier-grade NAT). If people behind one
address hit 429s, raise the bucket rather than drop the check. Watch the `429` count in the logs
for the first week.

**After release:** watch the 429 count daily for the first week (Cloudflare Security → Analytics, by path); a jump on `/api/feed` or `/api/tiles` from one mobile carrier's addresses means a shared address, not a copier.

## What an operator can add outside the code (owner's Cloudflare account)

The header check stops a casual script or another website; a determined copier can forge headers
and spread over many addresses. The next layers are at the edge, not in this repository:

1. **Bot Fight Mode** (free) or **Super Bot Fight Mode / Bot Management**: challenge or block
   "definitely automated" traffic; leave verified bots (search engines) allowed so pages stay indexed.
2. **WAF custom rule**: block `/api/*` (not `/api/health`, not `/api/card/*`) when
   `http.request.headers["sec-fetch-site"]` is not `same-origin` and the user agent is not a browser
   — the same rule as the app, earlier and cheaper.
3. **Rate-limiting rules** on the page routes (`/w/*`, `/place/*`, `/firm/*`, `/office/*`,
   `/search`): a person reads a few pages a minute; something like 60 pages a minute per IP for a
   managed challenge, not a block (carrier NAT again).
4. **Block known hosting ASNs** (data-centre ranges) from `/api/*` with a managed challenge, since
   people use phones and home lines, not servers.
5. **Turnstile** (invisible) on search or deep paging if scraping through the pages shows up.
6. Watch **Security → Analytics** for paths with many 403s or 429s.

## Left open

- The old bulk file `~/services/deshmap/exports/public/deshmap-ocds-releases.jsonl.gz` (and its
  manifest) is still on disk; nothing serves it. Delete it or keep it: owner's call.
- `UNPUBLISHABLE_LICENCES` (`src/lib/loc/licence.ts`) gates nothing now; it is kept, tested, for
  any file the owner may allow later (docs/LOCATE.md, docs/DATA.md).
- `explain.int.test.ts` was not run here (heavy; the database was busy with a refresh). Its page walk
  was changed to 9 pages to fit the cap.
