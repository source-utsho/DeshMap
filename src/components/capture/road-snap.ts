// Which LGED road the phone is on (docs/DESIGN.md "Capture and Find it", docs/LOCATE.md method 9),
// worked out on the phone from the road tiles of the 3×3 block around it (/api/roads/12/x/y): the
// position never leaves the phone. Pure.
//
// On a road: within THIS_ROAD_M (30 m, LGED's lines can be tens of metres off) plus the fix's own
// accuracy, the accuracy counted up to GPS_LIST_M (50 m; a rougher fix asks for no roads at all).
// At a junction it cannot tell which: every road within the nearest's distance + max(10 m, accuracy),
// at most 3, nearest first. A road crosses tiles, so its parts are joined by road code first: one
// road cut at a tile edge is one road, not a junction with itself.

import { distanceToPath, type Fix } from '@/lib/contrib/confirm';
import { GPS_LIST_M, THIS_ROAD_M } from '@/components/camera/ar-math';
import { FIND_IT_ORDER } from '@/lib/map/camera-tile';
import type { StageKey } from '@/lib/i18n';
import type { LngLat } from '@/lib/map/config';

/** As /api/roads sends them (src/lib/data/capture.ts RoadLink, TileRoad). */
export interface RoadLink {
  rid: string;
  headlineBn: string | null;
  headlineEn: string | null;
  stage: string;
  workType: string | null;
  date: string | null;
}
export interface TileRoad {
  code: string;
  name: string | null;
  type: string | null;
  line: [number, number][][];
  links: RoadLink[];
  total: number;
}

/** A road the phone is on, with its parts from every tile joined. */
export interface SnappedRoad {
  code: string;
  name: string | null;
  type: string | null;
  distanceM: number;
  links: RoadLink[];
  total: number;
}

/** Roads closer to the nearest than this (or the accuracy, if more) are as likely: a junction. */
export const JUNCTION_M = 10;
/** At most this many roads are named at a junction. */
export const JUNCTION_MAX = 3;
/** "Works that name this road" lists at most this many (with the total). */
export const ROAD_WORKS_SHOWN = 5;

/** One road per code: the parts of every tile together (each tile sends the road's links alike). */
export function joinRoads(tiles: readonly TileRoad[]): TileRoad[] {
  const byCode = new Map<string, TileRoad>();
  for (const r of tiles) {
    const seen = byCode.get(r.code);
    if (!seen) byCode.set(r.code, { ...r, line: [...r.line], links: [...r.links] });
    else {
      seen.line.push(...r.line);
      for (const l of r.links) if (!seen.links.some((o) => o.rid === l.rid)) seen.links.push(l);
      seen.total = Math.max(seen.total, r.total);
    }
  }
  return [...byCode.values()];
}

/** Metres from the phone to a road (its nearest part). */
export function distanceToRoad(at: LngLat, road: Pick<TileRoad, 'line'>): number {
  let best = Infinity;
  for (const part of road.line) best = Math.min(best, distanceToPath(at, part));
  return best;
}

/** The road(s) the phone is on, nearest first; [] when none is near enough (or no position). */
export function snapToRoad(fix: Fix | null, tiles: readonly TileRoad[]): SnappedRoad[] {
  if (!fix || !Number.isFinite(fix.lng) || !Number.isFinite(fix.lat)) return [];
  const accuracy = Math.min(GPS_LIST_M, Math.max(0, Number.isFinite(fix.accuracy) ? fix.accuracy : GPS_LIST_M));
  const at: LngLat = [fix.lng, fix.lat];
  const on = THIS_ROAD_M + accuracy;
  const near = joinRoads(tiles)
    .map((r) => ({ road: r, d: distanceToRoad(at, r) }))
    .filter((r) => r.d <= on)
    .sort((a, b) => a.d - b.d || a.road.code.localeCompare(b.road.code));
  if (!near.length) return [];
  const within = near[0].d + Math.max(JUNCTION_M, accuracy);
  return near
    .filter((r) => r.d <= within)
    .slice(0, JUNCTION_MAX)
    .map(({ road, d }) => ({ code: road.code, name: road.name, type: road.type, distanceM: d, links: road.links, total: road.total }));
}

const stageRank = (s: string) => {
  const i = FIND_IT_ORDER.indexOf(s as StageKey);
  return i < 0 ? FIND_IT_ORDER.length : i;
};

/**
 * "Works that name this road": the links of the road(s) the phone is on, without the works already
 * listed by their pin or line (`skip`), each work once, FIND_IT_ORDER then newest first, at most
 * `max`; `total` counts them all (the server's totals, less the skipped ones it sent).
 */
export function roadWorks(roads: readonly SnappedRoad[], skip: ReadonlySet<string>, max = ROAD_WORKS_SHOWN): { works: RoadLink[]; total: number } {
  const seen = new Set<string>();
  const all: RoadLink[] = [];
  let total = 0;
  for (const road of roads) {
    total += road.total;
    for (const l of road.links) {
      if (seen.has(l.rid)) {
        total--;
        continue;
      }
      seen.add(l.rid);
      if (skip.has(l.rid)) total--;
      else all.push(l);
    }
  }
  all.sort((a, b) => stageRank(a.stage) - stageRank(b.stage) || (b.date ?? '').localeCompare(a.date ?? '') || a.rid.localeCompare(b.rid));
  return { works: all.slice(0, max), total: Math.max(total, all.length) };
}
