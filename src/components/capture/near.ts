// The phone's side of "which work is near" (docs/DESIGN.md "Capture and Find it"): which zoom-12 tile
// the phone is in (worked out here; only the 3×3 block of tiles around it is requested), the near works of that tile turned into
// candidates nearest first, and the site to ask "Is this the site?" about. Pure, except nearWorks()
// and nearRoads(), which fetch the tiles by their numbers.

import { distanceToSite, PHOTO_YES_METRES, type Fix, type SiteShape } from '@/lib/contrib/confirm';
import type { LngLat } from '@/lib/map/config';
import type { TileRoad } from './road-snap';

/** As /api/near and /api/capture/work send them (src/lib/data/capture.ts NearSite, NearWork, CaptureWork). */
export type NearSite = { key: string; pin: [number, number] } | { key: string; line: [number, number][][] };
export interface NearWork {
  rid: string;
  headlineBn: string | null;
  headlineEn: string | null;
  /** The source's own title: only while people's posts are on. */
  title?: string | null;
  stage: string | null;
  workType: string | null;
  sites: NearSite[];
}
export interface CaptureWork {
  rid: string;
  headlineBn: string | null;
  headlineEn: string | null;
  stage: string;
  precision: number;
  purchase: boolean;
  place: { placeId: string; tier: string; nameBn: string; nameEn: string; slug: string } | null;
  sites: NearSite[];
}

export const NEAR_ZOOM = 12;

/** The slippy-map tile (x, y) a point is in at a zoom. */
export function tileOf([lng, lat]: LngLat, z: number): [number, number] {
  const n = 2 ** z;
  const x = Math.floor(((lng + 180) / 360) * n);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return [Math.min(n - 1, Math.max(0, x)), Math.min(n - 1, Math.max(0, y))];
}

/**
 * The tiles to fetch: always the 3×3 block around the phone's own zoom-12 tile, wherever in that
 * tile the phone is. Everything within 300 m is covered (a z12 tile is about 9 km wide in
 * Bangladesh), and the set of requests is the same at every point of the tile, so together they
 * reveal only the centre tile, never which edge or corner the phone is near (asking only for the
 * neighbours the phone is close to would narrow it to a 600 m band or box). Callers that want near
 * works (the capture flow, the camera view) fetch them all through nearWorks().
 */
export function tilesAround(at: LngLat): [number, number][] {
  const [cx, cy] = tileOf(at, NEAR_ZOOM);
  const last = 2 ** NEAR_ZOOM - 1;
  const out: [number, number][] = [];
  for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) {
    const x = cx + dx;
    const y = cy + dy;
    if (x >= 0 && y >= 0 && x <= last && y <= last) out.push([x, y]);
  }
  return out;
}

export const shapeOf = (s: NearSite): SiteShape => ('pin' in s ? { kind: 'pin', at: s.pin } : { kind: 'line', path: s.line });

export interface Candidate {
  work: NearWork;
  distanceM: number;
  /** The site nearest the phone. */
  site: NearSite;
}

/** Works with a site within `within` metres, nearest first (an open tender before others at the same distance). */
export function candidatesNear(at: LngLat, works: readonly NearWork[], within = PHOTO_YES_METRES): Candidate[] {
  const out: Candidate[] = [];
  for (const work of works) {
    let best: Candidate | null = null;
    for (const site of work.sites) {
      const d = distanceToSite(at, shapeOf(site));
      if (d <= within && (!best || d < best.distanceM)) best = { work, distanceM: d, site };
    }
    if (best) out.push(best);
  }
  const rank = (c: Candidate) => (c.work.stage === 'tender_open' ? 0 : 1);
  return out.sort((a, b) => Math.round(a.distanceM / 10) - Math.round(b.distanceM / 10) || rank(a) - rank(b) || a.distanceM - b.distanceM);
}

/** The site of a chosen work to ask about: the one nearest the phone, or the first without a position. */
export function siteToAsk(sites: readonly NearSite[], fix: Fix | null): NearSite | null {
  if (!sites.length) return null;
  if (!fix) return sites[0];
  let best = sites[0];
  let bestD = Infinity;
  for (const s of sites) {
    const d = distanceToSite([fix.lng, fix.lat], shapeOf(s));
    if (d < bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

/** Fetches the near works of the 3×3 block of tiles around a point. Only the tile numbers go in the requests. */
export async function nearWorks(at: LngLat, signal?: AbortSignal): Promise<NearWork[]> {
  const lists = await Promise.all(
    tilesAround(at).map(async ([x, y]) => {
      const r = await fetch(`/api/near/${NEAR_ZOOM}/${x}/${y}`, { signal, credentials: 'same-origin' });
      if (!r.ok) throw new Error(`near ${r.status}`);
      return ((await r.json()) as { works: NearWork[] }).works;
    }),
  );
  const byRid = new Map<string, NearWork>();
  for (const list of lists) for (const w of list) {
    const seen = byRid.get(w.rid);
    if (!seen) byRid.set(w.rid, { ...w, sites: [...w.sites] });
    else for (const s of w.sites) if (!seen.sites.some((o) => o.key === s.key)) seen.sites.push(s);
  }
  return [...byRid.values()];
}

/**
 * Fetches the LGED road tiles of the same 3×3 block (/api/roads, tile numbers only); the road the
 * phone is on is worked out here (road-snap.ts snapToRoad, which joins a road's tiles).
 */
export async function nearRoads(at: LngLat, signal?: AbortSignal): Promise<TileRoad[]> {
  const lists = await Promise.all(
    tilesAround(at).map(async ([x, y]) => {
      const r = await fetch(`/api/roads/${NEAR_ZOOM}/${x}/${y}`, { signal, credentials: 'same-origin' });
      if (!r.ok) throw new Error(`roads ${r.status}`);
      return ((await r.json()) as { roads: TileRoad[] }).roads;
    }),
  );
  return lists.flat();
}

/** A place feature from the map's place tiles (union tier): its id, its box, its "Find it" count. */
export interface TilePlace {
  id: string;
  bbox: [number, number, number, number] | null;
  unknown: number;
}

/** Metres from a point to a box (0 inside it). */
export function metresToBox([lng, lat]: LngLat, [w, s, e, n]: readonly [number, number, number, number]): number {
  const dx = Math.max(w - lng, 0, lng - e) * 111_320 * Math.cos((lat * Math.PI) / 180);
  const dy = Math.max(s - lat, 0, lat - n) * 110_574;
  return Math.hypot(dx, dy);
}

/**
 * The places whose works to list in "Find it", worked out on the phone: the one the phone is in,
 * then the nearest others (by their boxes) that have works to find, within `within` metres. Only
 * their ids are ever requested.
 */
export function findItPlaceIds(at: LngLat, current: string | null, places: readonly TilePlace[], max = 3, within = 3_000): string[] {
  const out = current ? [current] : [];
  const others = places
    .filter((p) => p.id !== current && p.unknown > 0 && p.bbox)
    .map((p) => ({ id: p.id, d: metresToBox(at, p.bbox!) }))
    .filter((p) => p.d <= within)
    .sort((a, b) => a.d - b.d || a.id.localeCompare(b.id));
  for (const p of others) {
    if (out.length >= max) break;
    if (!out.includes(p.id)) out.push(p.id);
  }
  return out;
}
