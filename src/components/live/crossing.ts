// When the phone says "You're in Rayed union" (docs/DESIGN.md "Live map", boundary notice). The
// union (or pourashava, or the upazila where no union outline holds the point) comes from the
// near-me lookup on the phone; this file decides when a change of place is real enough to say.
// Pure: the position never leaves the phone, and nothing here sends anything.

import { contains, GEO_SCALE, quantise, type GeoPlace } from '@/lib/map/geo-codec';
import type { LngLat } from './geo-math';

const METRES_PER_DEGREE = 111_320;

/** Metres from the point to the nearest edge of the place: positive inside, negative outside. */
export function insideBy(place: GeoPlace, point: LngLat): number {
  const [qx, qy] = quantise(point);
  // A degree of longitude is shorter than one of latitude by cos(latitude).
  const kx = Math.cos((point[1] * Math.PI) / 180);
  let best = Infinity;
  for (const ring of place.rings) {
    const n = ring.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ax = ring[2 * j] * kx;
      const ay = ring[2 * j + 1];
      const dx = ring[2 * i] * kx - ax;
      const dy = ring[2 * i + 1] - ay;
      const px = qx * kx;
      const len = dx * dx + dy * dy;
      const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (qy - ay) * dy) / len));
      const ex = ax + t * dx - px;
      const ey = ay + t * dy - qy;
      best = Math.min(best, ex * ex + ey * ey);
    }
  }
  if (best === Infinity) return -Infinity;
  const metres = (Math.sqrt(best) / GEO_SCALE) * METRES_PER_DEGREE;
  return contains(place, point) ? metres : -metres;
}

/** One reading: the place the phone is in now (null: none found), how far inside it, and the fix's accuracy. */
export interface AreaFix {
  areaId: string | null;
  /** Metres past the place's edge, inside it. */
  inside: number;
  /** The fix's accuracy radius, metres. */
  accuracy: number;
  /** Milliseconds (any clock that only goes forward). */
  at: number;
}

export interface Crossing {
  areaId: string;
  /** The accuracy circle still reaches over the line: the notice says "probably". */
  probably: boolean;
  /** The first place found since following started (no line was crossed). */
  first: boolean;
}

/** The rules (DESIGN "Live map"): no flapping on a border road, no repeats while walking to and fro. */
export const CROSSING_RULES = {
  /** A fix counts only when its accuracy is better than this. */
  accuracyM: 100,
  /** …and it is this far inside the new place. */
  pastLineM: 50,
  /** …this many such fixes in a row to cross a line (the first place, where no line was crossed, needs one). */
  fixesInRow: 2,
  /** The same place is announced at most once in this long. */
  repeatMs: 10 * 60_000,
} as const;

export class CrossingTracker {
  private current: string | null = null;
  private candidate: { id: string; n: number } | null = null;
  private readonly said = new Map<string, number>();

  /** The place the phone is taken to be in (after the rules), or null before the first. */
  get area(): string | null {
    return this.current;
  }

  /** Feeds one fix; returns the crossing to announce, if any. */
  update(fix: AreaFix, rules = CROSSING_RULES): Crossing | null {
    if (fix.areaId === null || fix.areaId === this.current) {
      this.candidate = null;
      return null;
    }
    const good = fix.accuracy < rules.accuracyM && fix.inside > rules.pastLineM;
    if (!good) {
      this.candidate = null;
      return null;
    }
    this.candidate = this.candidate?.id === fix.areaId ? { id: fix.areaId, n: this.candidate.n + 1 } : { id: fix.areaId, n: 1 };
    const first = this.current === null;
    if (!first && this.candidate.n < rules.fixesInRow) return null;

    this.current = fix.areaId;
    this.candidate = null;
    const last = this.said.get(fix.areaId);
    if (last !== undefined && fix.at - last < rules.repeatMs) return null;
    this.said.set(fix.areaId, fix.at);
    return { areaId: fix.areaId, probably: fix.accuracy >= fix.inside, first };
  }

  /** Following stopped: the next start begins afresh, but places just announced are not repeated. */
  reset(): void {
    this.current = null;
    this.candidate = null;
  }
}

/**
 * Battery saver (DESIGN "Live map": fewer fixes when the phone is still). A phone is still when
 * every fix for `stillAfterMs` stayed within a small circle of the first; GPS wanders a few metres
 * even on a table, more indoors, so the circle grows with the fix's accuracy (up to 50 m).
 */
export class StillDetector {
  private anchor: { lngLat: LngLat; at: number } | null = null;

  constructor(
    private readonly stillAfterMs = 30_000,
    private readonly minMoveM = 15,
  ) {}

  update(lngLat: LngLat, accuracy: number, at: number, distance: (a: LngLat, b: LngLat) => number): 'moving' | 'still' {
    const radius = Math.max(this.minMoveM, Math.min(accuracy, 50));
    if (!this.anchor || distance(this.anchor.lngLat, lngLat) > radius) {
      this.anchor = { lngLat, at };
      return 'moving';
    }
    return at - this.anchor.at >= this.stillAfterMs ? 'still' : 'moving';
  }

  reset(): void {
    this.anchor = null;
  }
}
