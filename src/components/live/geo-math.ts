// The live map's arithmetic (docs/DESIGN.md "Live map"): easing the dot and the bearing between
// fixes, where to put the camera so the dot sits low on the screen, compass readings, the size of
// the accuracy halo and of the heading cone, and distances said the way people say them. Pure and
// isomorphic; nothing here leaves the phone.

export type LngLat = [lng: number, lat: number];

/** Mean earth radius (IUGG), metres. */
const EARTH_M = 6_371_008.8;
/** MapLibre's world at zoom 0 is one 512 px tile. */
const TILE_PX = 512;
const RAD = Math.PI / 180;

/** An angle in degrees, brought into [0, 360). */
export function normDeg(deg: number): number {
  const d = deg % 360;
  return d < 0 ? d + 360 : d === 0 ? 0 : d;
}

/** The signed turn from one bearing to another the short way round, in (-180, 180]. */
export function shortestTurn(from: number, to: number): number {
  const d = normDeg(to - from);
  return d > 180 ? d - 360 : d;
}

/**
 * How far to move towards a target in one frame: a critically damped exponential approach with time
 * constant `tauMs`, so the result does not depend on the frame rate (a slow phone moves the same
 * distance in one long frame as a fast one in three short ones). 0 ≤ k ≤ 1.
 */
export function approach(dtMs: number, tauMs: number): number {
  if (!(tauMs > 0)) return 1;
  return 1 - Math.exp(-Math.max(0, dtMs) / tauMs);
}

/** A bearing moved a share `k` of the short way towards a target. */
export function easeAngle(current: number, target: number, k: number): number {
  return normDeg(current + shortestTurn(current, target) * k);
}

/** Under this many degrees from where it is turning to, the map is there. */
export const TURNED_DEG = 0.1;

/**
 * One frame of the map turning towards a bearing: eased a share `k` of the way, and onto the
 * bearing itself once it is within TURNED_DEG. Without the snap a turn ended up to a tenth of a
 * degree short, and in the last tenths a short frame moved it by less than the camera counts as a
 * change, so it never got there and the frame loop ran on.
 */
export function turnTowards(current: number, target: number, k: number): { bearing: number; turning: boolean } {
  const bearing = easeAngle(current, target, k);
  return Math.abs(shortestTurn(bearing, target)) > TURNED_DEG ? { bearing, turning: true } : { bearing: normDeg(target), turning: false };
}

/** A point moved a share `k` of the way towards a target (fine over the few metres between fixes). */
export function easePoint(current: LngLat, target: LngLat, k: number): LngLat {
  return [current[0] + (target[0] - current[0]) * k, current[1] + (target[1] - current[1]) * k];
}

/** Great-circle distance in metres. */
export function metresBetween(a: LngLat, b: LngLat): number {
  const dLat = (b[1] - a[1]) * RAD;
  const dLng = (b[0] - a[0]) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Metres on the ground under one CSS pixel at a latitude and zoom (Web Mercator, 512 px tiles). */
export function metresPerPixel(lat: number, zoom: number): number {
  return (2 * Math.PI * EARTH_M * Math.cos(lat * RAD)) / (TILE_PX * 2 ** zoom);
}

/** Diameter in pixels of a circle of `radiusM` metres on the ground, at most `max` (a DOM element's sane size). */
export function circlePx(radiusM: number, lat: number, zoom: number, max = 4096): number {
  return Math.min(max, (2 * radiusM) / metresPerPixel(lat, zoom));
}

function toWorld([lng, lat]: LngLat, zoom: number): [number, number] {
  const size = TILE_PX * 2 ** zoom;
  const y = Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2));
  return [((lng + 180) / 360) * size, (0.5 - y / (2 * Math.PI)) * size];
}

function fromWorld([x, y]: [number, number], zoom: number): LngLat {
  const size = TILE_PX * 2 ** zoom;
  const lng = (x / size) * 360 - 180;
  const lat = (2 * Math.atan(Math.exp((0.5 - y / size) * 2 * Math.PI)) - Math.PI / 2) / RAD;
  return [lng, lat];
}

/**
 * The camera centre that puts `dot` `belowPx` pixels below the middle of the visible map, with the
 * map turned to `bearing` (the direction that is up). The camera's centre is what MapLibre puts in
 * the middle of the padded viewport, so the centre is the point that far "up" the screen from the dot.
 */
export function followCentre(dot: LngLat, bearing: number, belowPx: number, zoom: number): LngLat {
  if (belowPx === 0) return dot;
  const [x, y] = toWorld(dot, zoom);
  // Screen-up on the ground is the bearing's direction: east is +x, north is -y in world pixels.
  const b = bearing * RAD;
  return fromWorld([x + belowPx * Math.sin(b), y - belowPx * Math.cos(b)], zoom);
}

/**
 * How far below the camera's centre the dot sits, in pixels, so that it is two thirds of the way
 * down the map the visitor can see (DESIGN "Live map"). `top` and `paddedBottom` are the camera's
 * padding edges (its centre is half-way between them); `visibleBottom` is where the view really
 * ends, which can be higher (the legend over the map's foot). Negative: above the centre.
 */
export function dotDropPx(top: number, visibleBottom: number, paddedBottom: number): number {
  return dotY(top, visibleBottom, paddedBottom) - (top + paddedBottom) / 2;
}

/** Room left under the dot's centre at the foot of the view (the dot is 22 px across). */
const DOT_FOOT_PX = 12;

/**
 * Where the dot stands, in pixels from the top of the map: two thirds of the way down what can be
 * seen (as dotDropPx), but never above `notAbove` — under a card over the top of the map (the
 * boundary notice, the calibration hint) with room for the heading cone — as far as the view goes.
 */
export function dotY(top: number, visibleBottom: number, paddedBottom: number, notAbove = -Infinity): number {
  const bottom = Math.max(top, Math.min(visibleBottom, paddedBottom));
  const y = top + ((bottom - top) * 2) / 3;
  return notAbove > y ? Math.min(notAbove, Math.max(y, bottom - DOT_FOOT_PX)) : y;
}

/**
 * One frame of the glide onto the visitor: the camera centre, at the frame's new zoom, that leaves
 * the dot a share `1 - k` of its distance on the screen from where following puts it, however much
 * the zoom changed in the frame. Easing the centre in degrees and the zoom side by side lets that
 * distance grow 2^Δzoom-fold before it shrinks: from the country view the dot swung off the screen
 * and back (independent check of X1). `from` is the camera centre at `zoom0`; `wanted0` and
 * `wanted1` are where following puts the centre at `zoom0` and at `zoom1`.
 */
export function glideCentre(from: LngLat, wanted0: LngLat, zoom0: number, wanted1: LngLat, zoom1: number, k: number): LngLat {
  const [fx, fy] = toWorld(from, zoom0);
  const [ax, ay] = toWorld(wanted0, zoom0);
  const [bx, by] = toWorld(wanted1, zoom1);
  return fromWorld([bx - (1 - k) * (ax - fx), by - (1 - k) * (ay - fy)], zoom1);
}

/**
 * A compass heading (clockwise from north, of the top of the screen) from an absolute
 * `deviceorientation` alpha, which counts counter-clockwise, and the screen's own turn
 * (`screen.orientation.angle`: 90 when the phone lies on its left side).
 */
export function headingFromAlpha(alpha: number, screenAngle = 0): number {
  return normDeg(360 - alpha + screenAngle);
}

/** iPhone: `webkitCompassHeading` is already clockwise from north for the top of the phone held upright. */
export function headingFromWebkit(compassHeading: number, screenAngle = 0): number {
  return normDeg(compassHeading + screenAngle);
}

/** The cone never narrower than this (a phone compass is off by 5–15°), never wider than this. */
export const CONE_MIN = 30;
export const CONE_MAX = 90;
/** Width of the cone when the phone gives no estimate of its compass's error (Android). */
export const CONE_UNKNOWN = 60;
/** An iPhone saying its compass is off by more than this is "poor": widest cone, calibration hint. */
export const COMPASS_POOR_DEG = 25;

/**
 * The cone's full width in degrees from the compass's own estimate of its error (± degrees; null when
 * the phone gives none; negative when the phone says it cannot tell, which iPhones do until calibrated).
 */
export function coneWidth(accuracyDeg: number | null): number {
  if (accuracyDeg === null || !Number.isFinite(accuracyDeg)) return CONE_UNKNOWN;
  if (accuracyDeg < 0 || accuracyDeg > COMPASS_POOR_DEG) return CONE_MAX;
  return Math.min(CONE_MAX, Math.max(CONE_MIN, 2 * accuracyDeg));
}

/**
 * A compass reading this close to the last one taken (and with the same cone) changes nothing on the screen: a
 * phone lying still sends tens of readings a second that differ by tenths of a degree, and each
 * one taken would redraw the map (independent check of X1).
 */
export const COMPASS_DEADBAND_DEG = 1;

export function compassMoved(last: { heading: number; accuracy: number | null } | null, next: { heading: number; accuracy: number | null }): boolean {
  if (!last || coneWidth(last.accuracy) !== coneWidth(next.accuracy) || compassPoor(last.accuracy) !== compassPoor(next.accuracy)) return true;
  return Math.abs(shortestTurn(last.heading, next.heading)) >= COMPASS_DEADBAND_DEG;
}

export function compassPoor(accuracyDeg: number | null): boolean {
  return accuracyDeg !== null && (accuracyDeg < 0 || accuracyDeg > COMPASS_POOR_DEG);
}

/**
 * A distance as DESIGN says to speak it: never exact. Under 20 m "very near"; to 10 m under 100 m,
 * to 50 m under 1 km, then to 0.1 km.
 */
export type SpokenDistance = { kind: 'near' } | { kind: 'm'; value: number } | { kind: 'km'; value: number };

export function spokenDistance(metres: number): SpokenDistance {
  if (!(metres >= 20)) return { kind: 'near' };
  if (metres < 95) return { kind: 'm', value: Math.round(metres / 10) * 10 };
  if (metres < 975) return { kind: 'm', value: Math.max(100, Math.round(metres / 50) * 50) };
  return { kind: 'km', value: Math.round(metres / 100) / 10 };
}

/** Nearest point of a line (a road work) to a point, and how far it is, in metres. */
export function nearestOnLine(point: LngLat, line: readonly LngLat[]): { at: LngLat; metres: number } | null {
  if (line.length === 0) return null;
  // A local flat projection around the point: exact enough over the few hundred metres asked about.
  const kx = Math.cos(point[1] * RAD) * RAD * EARTH_M;
  const ky = RAD * EARTH_M;
  const px = (p: LngLat) => (p[0] - point[0]) * kx;
  const py = (p: LngLat) => (p[1] - point[1]) * ky;
  let best: { at: LngLat; d2: number } | null = null;
  for (let i = 0; i < line.length; i++) {
    const a = line[i];
    const b = line[Math.min(i + 1, line.length - 1)];
    const ax = px(a);
    const ay = py(a);
    const dx = px(b) - ax;
    const dy = py(b) - ay;
    const len = dx * dx + dy * dy;
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len));
    const x = ax + t * dx;
    const y = ay + t * dy;
    const d2 = x * x + y * y;
    if (!best || d2 < best.d2) best = { at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], d2 };
  }
  return best && { at: best.at, metres: Math.sqrt(best.d2) };
}
