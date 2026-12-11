// The camera view's arithmetic (docs/DESIGN.md "Camera view"): which works are near, in which
// direction, where their cards stand on the screen, and whether the phone's sensors are good enough
// to float cards at all. Pure; everything here runs on the phone and nothing leaves it.

import type { CameraWork } from '@/lib/map/camera-tile';
import { metresBetween, nearestOnLine, normDeg, shortestTurn, type LngLat } from '@/components/live/geo-math';

const RAD = Math.PI / 180;

/** Cards for works within this distance (a line counts by its nearest point). */
export const NEAR_M = 1000;
/** At most this many cards float at once. */
export const MAX_CARDS = 6;
/** A road you are this close to is "this road". */
export const THIS_ROAD_M = 30;
/** The shutter offers the nearest exact work this close (DESIGN "Capture and Find it"). */
export const SHUTTER_M = 300;
/** No card floats when the compass says it is off by more than this, or the position by more than GPS_LIST_M. */
export const COMPASS_LIST_DEG = 30;
export const GPS_LIST_M = 50;
/**
 * Horizontal field of view of a phone's main camera across the long side of its picture. No web API
 * gives it; phones' main cameras are 24-28 mm equivalent, 65-70° on the long side. An error here
 * moves a card by a few degrees at the edges, within what the compass is off by anyway.
 */
export const CAMERA_LONG_FOV_DEG = 66;

/** Initial great-circle bearing from one point to another, degrees clockwise from north. */
export function bearingTo(from: LngLat, to: LngLat): number {
  const [l1, p1] = [from[0] * RAD, from[1] * RAD];
  const [l2, p2] = [to[0] * RAD, to[1] * RAD];
  const y = Math.sin(l2 - l1) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(l2 - l1);
  return normDeg(Math.atan2(y, x) / RAD);
}

/**
 * Where the back camera points, degrees clockwise from north, from an absolute `deviceorientation`
 * (alpha, beta, gamma; W3C: earth frame x east, y north, z up, R = Rz(α)·Rx(β)·Ry(γ)): the
 * direction of the device's −z axis on the ground. Held upright that is the camera's view whatever
 * the tilt; lying nearly flat the camera looks at the ground, and the top of the phone is used.
 */
export function cameraHeading(alpha: number, beta: number, gamma: number): number {
  const [a, b, g] = [alpha * RAD, beta * RAD, gamma * RAD];
  const east = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g);
  const north = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g);
  if (Math.hypot(east, north) < 0.3) return normDeg(360 - alpha);
  return normDeg(Math.atan2(east, north) / RAD);
}

/**
 * The horizontal field of view the pane shows, in degrees: the camera's picture (videoW × videoH, its
 * long side spanning `longFov`) scaled to cover the pane (object-fit: cover) and cut to its width.
 */
export function visibleFov(videoW: number, videoH: number, paneW: number, paneH: number, longFov = CAMERA_LONG_FOV_DEG): number {
  if (!(videoW > 0 && videoH > 0 && paneW > 0 && paneH > 0)) return 40;
  const halfLong = Math.tan((longFov / 2) * RAD);
  const halfAcross = videoW >= videoH ? halfLong : halfLong * (videoW / videoH);
  // Cover: the picture is scaled by the larger ratio; the share of its width that stays visible.
  const scale = Math.max(paneW / videoW, paneH / videoH);
  const shown = Math.min(1, paneW / (videoW * scale));
  return (2 * Math.atan(halfAcross * shown)) / RAD;
}

/** The x (px from the pane's left) of a direction `rel` degrees right of the view's centre, or null outside the view. */
export function projectX(rel: number, fovDeg: number, width: number): number | null {
  if (Math.abs(rel) >= fovDeg / 2) return null;
  const f = width / 2 / Math.tan((fovDeg / 2) * RAD);
  return width / 2 + f * Math.tan(rel * RAD);
}

export interface Near {
  work: CameraWork;
  /** Metres to the nearest site or point of the road. */
  metres: number;
  /** Bearing to that point. */
  bearing: number;
  /** A road line (not a pin) is the nearest. */
  line: boolean;
}

/** How far a work is, and in which direction (its nearest site or point of its road). */
export function nearestOf(here: LngLat, work: CameraWork): Near | null {
  let best: { at: LngLat; metres: number; line: boolean } | null = null;
  for (const p of work.pts ?? []) {
    const m = metresBetween(here, p);
    if (!best || m < best.metres) best = { at: p, metres: m, line: false };
  }
  for (const l of work.lines ?? []) {
    const n = nearestOnLine(here, l);
    if (n && (!best || n.metres < best.metres)) best = { ...n, line: true };
  }
  return best && { work, metres: best.metres, bearing: bearingTo(here, best.at), line: best.line };
}

/**
 * The works within NEAR_M, nearest first; at the same distance (to 10 m, what GPS can tell) an open
 * tender comes first. Duplicates across tiles are counted once.
 */
export function worksNear(here: LngLat, works: readonly CameraWork[], radius = NEAR_M): Near[] {
  const seen = new Set<string>();
  const out: Near[] = [];
  for (const w of works) {
    if (seen.has(w.rid)) continue;
    seen.add(w.rid);
    const n = nearestOf(here, w);
    if (n && n.metres <= radius) out.push(n);
  }
  const bucket = (m: number) => Math.round(m / 10);
  return out.sort((a, b) => bucket(a.metres) - bucket(b.metres) || Number(b.work.st === 'tender_open') - Number(a.work.st === 'tender_open') || a.metres - b.metres);
}

/** Why cards cannot float, or null when they can. */
export type ListReason = 'compass' | 'poorCompass' | 'gps' | null;

export function listReason(compass: { seen: boolean; accuracy: number | null }, gpsAccuracy: number | null): ListReason {
  if (gpsAccuracy !== null && gpsAccuracy > GPS_LIST_M) return 'gps';
  if (!compass.seen) return 'compass';
  if (compass.accuracy !== null && (compass.accuracy < 0 || compass.accuracy > COMPASS_LIST_DEG)) return 'poorCompass';
  return null;
}

export interface Placed {
  rid: string;
  /** Card's left and top, px; its scale. */
  x: number;
  y: number;
  scale: number;
  /** The arrow on the card: degrees right of straight ahead. */
  rel: number;
}

export interface Layout {
  placed: Placed[];
  /** Works within reach but outside the view, by side. */
  left: number;
  right: number;
}

/**
 * Where each card stands: across by its bearing against the heading, up by its distance (nearer
 * lower and a little larger), and never on another card (a later one steps up; one that finds no
 * room is left to the list). Works outside the view gather at the edges as counts.
 */
export function layoutCards(
  near: readonly Near[],
  heading: number,
  view: { width: number; height: number; fov: number; cardW: number; cardH: number; top: number; bottom: number },
  options: { reduced?: boolean; max?: number } = {},
): Layout {
  const placed: Placed[] = [];
  const boxes: [number, number, number, number][] = [];
  let left = 0;
  let right = 0;
  const gap = 8;
  for (const n of near) {
    const rel = shortestTurn(heading, n.bearing);
    const cx = projectX(rel, view.fov, view.width);
    if (cx === null) {
      if (rel < 0) left++;
      else right++;
      continue;
    }
    if (placed.length >= (options.max ?? MAX_CARDS)) continue;
    const share = Math.min(1, Math.max(0, n.metres / NEAR_M));
    const scale = options.reduced ? 1 : 1 - 0.15 * share;
    const w = view.cardW * scale;
    const h = view.cardH * scale;
    const x = Math.min(view.width - w - gap, Math.max(gap, cx - w / 2));
    // Nearer works stand lower: from just above the bottom band up to a third of the way down.
    let y = view.bottom - h - (view.bottom - h - view.top) * Math.sqrt(share) * 0.75;
    for (let i = 0; i < boxes.length; i++) {
      const [bx, by, bw, bh] = boxes[i];
      if (x < bx + bw && x + w > bx && y < by + bh && y + h > by) {
        y = by - h - gap;
        i = -1; // a step up may meet an earlier card: look again
      }
    }
    if (y < view.top) continue;
    boxes.push([x, y, w, h]);
    placed.push({ rid: n.work.rid, x, y, scale, rel });
  }
  return { placed, left, right };
}
