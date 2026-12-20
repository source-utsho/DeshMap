// Which LGED road the phone is on (docs/DESIGN.md "Capture and Find it", docs/LOCATE.md method 9),
// worked out on the phone from the road tiles of the 3×3 block around it (/api/roads/12/x/y): the
// position never leaves the phone. Pure.
//
// On a road: within THIS_ROAD_M (30 m, LGED's lines can be tens of metres off) plus the fix's own
// accuracy, the accuracy counted up to GPS_LIST_M (50 m; a rougher fix asks for no roads at all).
// At a junction it cannot tell which: every road within the nearest's distance + max(10 m, accuracy),
// at most 3, nearest first. A road crosses tiles, so its parts are joined by road code first: one
// road cut at a tile edge is one road, not a junction with itself.
//
// A tile also carries each road's approved open reports (photos sent by visitors that match no work,
// src/lib/contrib/open-report.ts), so the phone can show them for the road it is on without asking
// the server about that one road.

import { distanceToPath, type Fix } from '@/lib/contrib/confirm';
import type { PhotoShows } from '@/lib/contrib/photo-shows';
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
/** An approved open report on a road, as a road tile sends it (src/lib/contrib/store.ts RoadReports). */
export interface RoadReport {
  id: string;
  shows: PhotoShows | null;
  /** The day it was approved (Dhaka), YYYY-MM-DD. */
  date: string;
}

export interface TileRoad {
  code: string;
  name: string | null;
  type: string | null;
  line: [number, number][][];
  links: RoadLink[];
  total: number;
  /** Missing from a tile a browser kept from before open reports. */
  reports?: RoadReport[];
  reportsTotal?: number;
}

/** A road the phone is on, with its parts from every tile joined. */
export interface SnappedRoad {
  code: string;
  name: string | null;
  type: string | null;
  distanceM: number;
  links: RoadLink[];
  total: number;
  reports: RoadReport[];
  reportsTotal: number;
}

/** "Not on any of these roads", as the open report's road choice. */
export const NO_ROAD = '';

/**
 * The road an open report goes with: the one the person chose (none for NO_ROAD), else the only road
 * the phone is on. At a junction none is kept until the person chooses: the phone cannot tell which.
 * A choice no longer among the roads (the phone moved) keeps none.
 */
export function keptRoad<R extends { code: string }>(roads: readonly R[], choice: string | null): R | null {
  if (choice === NO_ROAD) return null;
  if (choice !== null) return roads.find((x) => x.code === choice) ?? null;
  return roads.length === 1 ? roads[0] : null;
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
    if (!seen) byCode.set(r.code, { ...r, line: [...r.line], links: [...r.links], reports: [...(r.reports ?? [])], reportsTotal: r.reportsTotal ?? 0 });
    else {
      seen.line.push(...r.line);
      for (const l of r.links) if (!seen.links.some((o) => o.rid === l.rid)) seen.links.push(l);
      seen.total = Math.max(seen.total, r.total);
      // Tiles fetched minutes apart may differ by a report: each once, the larger count.
      for (const o of r.reports ?? []) if (!seen.reports!.some((s) => s.id === o.id)) seen.reports!.push(o);
      seen.reportsTotal = Math.max(seen.reportsTotal ?? 0, r.reportsTotal ?? 0, seen.reports!.length);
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
    .map(({ road, d }) => ({
      code: road.code,
      name: road.name,
      type: road.type,
      distanceM: d,
      links: road.links,
      total: road.total,
      reports: [...(road.reports ?? [])].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
      reportsTotal: road.reportsTotal ?? 0,
    }));
}

const stageRank = (s: string) => {
  const i = FIND_IT_ORDER.indexOf(s as StageKey);
  return i < 0 ? FIND_IT_ORDER.length : i;
};

/**
 * "Works that name this road": the links of the road(s) the phone is on, without the works already
 * listed by their pin or line (`skip`), each work once, FIND_IT_ORDER then newest first, at most
 * `max`, and not the chosen work (`chosen`, shown above the list).
 *
 * `total` counts every work naming the road(s), the chosen one included (the server's totals, less
 * the skipped ones it sent): the server sends at most 8 a road, so a chosen work past those cannot be
 * told apart from the rest, and "N more" would be off by one; "N in all" is right either way.
 * `listed` is how many of them are on the screen (the list, and the chosen one when it is a link), so
 * the count is shown only when some are not.
 *
 * `keep` is the photo's type tap (src/lib/contrib/photo-shows.ts): a work it rules out is left out
 * of the list and of `total`, and counted in `hidden` (the chosen one is never hidden).
 */
export function roadWorks(
  roads: readonly SnappedRoad[],
  skip: ReadonlySet<string>,
  max = ROAD_WORKS_SHOWN,
  chosen: string | null = null,
  keep: (l: RoadLink) => boolean = () => true,
): { works: RoadLink[]; total: number; listed: number; hidden: number } {
  const seen = new Set<string>();
  const all: RoadLink[] = [];
  let total = 0;
  let hidden = 0;
  for (const road of roads) {
    total += road.total;
    for (const l of road.links) {
      if (seen.has(l.rid)) {
        total--;
        continue;
      }
      seen.add(l.rid);
      if (skip.has(l.rid)) total--;
      else if (l.rid !== chosen && !keep(l)) {
        total--;
        hidden++;
      } else all.push(l);
    }
  }
  all.sort((a, b) => stageRank(a.stage) - stageRank(b.stage) || (b.date ?? '').localeCompare(a.date ?? '') || a.rid.localeCompare(b.rid));
  const chosenHere = chosen !== null && all.some((l) => l.rid === chosen);
  const works = all.filter((l) => l.rid !== chosen).slice(0, max);
  return { works, total: Math.max(total, all.length), listed: works.length + (chosenHere ? 1 : 0), hidden };
}
