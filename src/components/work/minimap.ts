// Geometry for the work page's mini-map: GeoJSON from `pub` → SVG path data in a fixed box.
// Pure and isomorphic. The map is drawn as an inline SVG on the server (no map library, no tiles):
// a place's outline among its neighbours, like a printed survey map, in a few kilobytes of HTML.
//
// Projection: equirectangular with x scaled by cos(latitude) at the box's middle — at Bangladesh's
// latitudes (20.5°–26.7°N) the distortion against Web Mercator is under 1% across a district.

import type { GeoJsonGeometry, PlaceRef } from '@/lib/data/types';
import { placeName, type Lang, type Translator } from '@/lib/i18n';

export type Position = [number, number];

export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface Projection {
  width: number;
  height: number;
  /** [lon, lat] → [x, y] in the box (y down). */
  project(p: Position): Position;
}

/** The size of the drawing box. The page shows it at this aspect ratio, so percentages of it are positions on screen. */
export const MAP_BOX = { width: 640, height: 400 } as const;
/** The margin a work's frame is drawn with (share of the box on each side). */
export const FRAME_PAD = 0.07;

/** Every position in a geometry, flattened. */
function positionsOf(g: GeoJsonGeometry): Position[] {
  const out: Position[] = [];
  const walk = (c: unknown): void => {
    if (!Array.isArray(c)) return;
    if (c.length >= 2 && typeof c[0] === 'number' && typeof c[1] === 'number') {
      out.push([c[0], c[1]]);
      return;
    }
    for (const x of c) walk(x);
  };
  if (g.type === 'GeometryCollection') for (const part of g.geometries ?? []) out.push(...positionsOf(part));
  else walk(g.coordinates);
  return out;
}

export function boundsOf(geometries: (GeoJsonGeometry | null | undefined)[]): Bounds | null {
  let b: Bounds | null = null;
  for (const g of geometries) {
    if (!g) continue;
    for (const [x, y] of positionsOf(g)) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (!b) b = { west: x, south: y, east: x, north: y };
      else {
        b.west = Math.min(b.west, x);
        b.east = Math.max(b.east, x);
        b.south = Math.min(b.south, y);
        b.north = Math.max(b.north, y);
      }
    }
  }
  return b;
}

/**
 * Fits `bounds` into a width×height box with `pad` (a share of the box) on every side, keeping the
 * shape's proportions. A degenerate box (one point) gets a minimum span so it is not infinitely zoomed.
 */
export function fitProjection(bounds: Bounds, width: number = MAP_BOX.width, height: number = MAP_BOX.height, pad = 0.08, minSpanDeg = 0.02): Projection {
  const midLat = (bounds.south + bounds.north) / 2;
  const kx = Math.cos((midLat * Math.PI) / 180);
  const spanX = Math.max((bounds.east - bounds.west) * kx, minSpanDeg * kx);
  const spanY = Math.max(bounds.north - bounds.south, minSpanDeg);
  const innerW = width * (1 - 2 * pad);
  const innerH = height * (1 - 2 * pad);
  const scale = Math.min(innerW / spanX, innerH / spanY);
  const cx = ((bounds.west + bounds.east) / 2) * kx;
  const cy = (bounds.south + bounds.north) / 2;
  return {
    width,
    height,
    project: ([lon, lat]) => [width / 2 + (lon * kx - cx) * scale, height / 2 - (lat - cy) * scale],
  };
}

function perpendicular(p: Position, a: Position, b: Position): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Douglas–Peucker in screen units: points closer than `tolerance` to the simplified line go. Iterative (rings of thousands of points). */
export function simplify(points: Position[], tolerance: number): Position[] {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    let worst = -1;
    let at = -1;
    for (let k = i + 1; k < j; k++) {
      const d = perpendicular(points[k], points[i], points[j]);
      if (d > worst) {
        worst = d;
        at = k;
      }
    }
    if (at >= 0 && worst > tolerance) {
      keep[at] = 1;
      stack.push([i, at], [at, j]);
    }
  }
  return points.filter((_, k) => keep[k] === 1);
}

/** Numbers of a path, written as SVG allows: no space before a minus sign. */
function joinNumbers(nums: number[]): string {
  let out = '';
  for (const n of nums) out += out === '' || n < 0 ? String(n) : ` ${n}`;
  return out;
}

/**
 * One ring or line as path data in whole units of the box (at most half a unit off, under a
 * pixel at the sizes it is drawn) and relative steps ("M12 30l3-2 4 5"): the outlines are the
 * bulk of a work page's HTML, and short integers are half the bytes of decimals.
 */
function ringPath(ring: Position[], proj: Projection, tolerance: number, closed: boolean): string {
  const projected = simplify(
    ring.map((p) => proj.project(p)),
    tolerance,
  );
  const pts: Position[] = [];
  for (const [x, y] of projected) {
    const p: Position = [Math.round(x), Math.round(y)];
    const last = pts[pts.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) pts.push(p);
  }
  // A ring that shrinks below a pixel says nothing at this scale.
  if (closed && pts.length < 3) return '';
  if (!closed && pts.length < 2) return '';
  const steps: number[] = [];
  for (let i = 1; i < pts.length; i++) steps.push(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return `M${joinNumbers(pts[0])}l${joinNumbers(steps)}${closed ? 'z' : ''}`;
}

/** SVG path data for a (Multi)Polygon or (Multi)LineString; '' for points and empty shapes. */
export function pathOf(g: GeoJsonGeometry | null | undefined, proj: Projection, tolerance = 0.6): string {
  if (!g) return '';
  const c = g.coordinates as unknown;
  switch (g.type) {
    case 'Polygon':
      return (c as Position[][]).map((ring) => ringPath(ring, proj, tolerance, true)).join('');
    case 'MultiPolygon':
      return (c as Position[][][]).flatMap((poly) => poly.map((ring) => ringPath(ring, proj, tolerance, true))).join('');
    case 'LineString':
      return ringPath(c as Position[], proj, tolerance, false);
    case 'MultiLineString':
      return (c as Position[][]).map((line) => ringPath(line, proj, tolerance, false)).join('');
    case 'GeometryCollection':
      return (g.geometries ?? []).map((part) => pathOf(part, proj, tolerance)).join('');
    default:
      return '';
  }
}

/** The points of a Point / MultiPoint, projected. */
export function pointsOf(g: GeoJsonGeometry | null | undefined, proj: Projection): Position[] {
  if (!g) return [];
  if (g.type === 'Point') return [proj.project(g.coordinates as Position)];
  if (g.type === 'MultiPoint') return (g.coordinates as Position[]).map((p) => proj.project(p));
  if (g.type === 'GeometryCollection') return (g.geometries ?? []).flatMap((part) => pointsOf(part, proj));
  return [];
}

/** A position in the box as CSS percentages, for HTML laid over the SVG (pins and labels keep their size at any width). */
export function toPercent([x, y]: Position, proj: Pick<Projection, 'width' | 'height'>): { left: string; top: string } {
  const pct = (v: number, of: number) => `${Math.round((v / of) * 10_000) / 100}%`;
  return { left: pct(x, proj.width), top: pct(y, proj.height) };
}

/**
 * Where a point falls on a drawing fitted to `fit`, in percent of the box; null outside the box
 * (a place the small map does not show is not squeezed onto its edge).
 */
export function markAt(fit: { bounds: Bounds; width: number; height: number } | undefined, point: Position | null): { left: string; top: string } | null {
  if (!fit || !point) return null;
  const proj = fitProjection(fit.bounds, fit.width, fit.height, FRAME_PAD);
  const [x, y] = proj.project(point);
  if (!(x >= 0 && x <= fit.width && y >= 0 && y <= fit.height)) return null;
  return toPercent([x, y], proj);
}

/** Metres of one degree of latitude, for a disc on a small map (0.5% off at worst in Bangladesh). */
const METRES_PER_DEGREE = 111_195;

/** The radius, in units of the box, of a disc of `metres` on the ground: the same in every direction. */
export function discRadius(proj: Projection, metres: number): number {
  return (Math.abs(proj.project([0, 0])[1] - proj.project([0, 1])[1]) * metres) / METRES_PER_DEGREE;
}

/** Where an "about here" ring and its disc go on a drawing: the ring in percent, the disc in units of the box. */
export interface RingAt {
  left: string;
  top: string;
  disc: { x: number; y: number; r: number };
}

/** As markAt, with the disc of `metres` round the point; null outside the box. */
export function ringAt(fit: { bounds: Bounds; width: number; height: number } | undefined, point: Position, metres: number): RingAt | null {
  const at = markAt(fit, point);
  if (!fit || !at) return null;
  const proj = fitProjection(fit.bounds, fit.width, fit.height, FRAME_PAD);
  const [x, y] = proj.project(point);
  const tenth = (v: number) => Math.round(v * 10) / 10;
  return { ...at, disc: { x: tenth(x), y: tenth(y), r: tenth(discRadius(proj, metres)) } };
}

/** `bounds` grown just enough to hold every point; the same object when they are inside already. */
export function holdPoints(bounds: Bounds, points: readonly Position[]): Bounds {
  const outside = points.some(([x, y]) => x < bounds.west || x > bounds.east || y < bounds.south || y > bounds.north);
  if (!outside) return bounds;
  return {
    west: Math.min(bounds.west, ...points.map((p) => p[0])),
    east: Math.max(bounds.east, ...points.map((p) => p[0])),
    south: Math.min(bounds.south, ...points.map((p) => p[1])),
    north: Math.max(bounds.north, ...points.map((p) => p[1])),
  };
}

export function parseGeometry(json: string | null | undefined): GeoJsonGeometry | null {
  if (!json) return null;
  try {
    const g = JSON.parse(json) as GeoJsonGeometry;
    return g && typeof g.type === 'string' ? g : null;
  } catch {
    return null;
  }
}

/**
 * Where the record itself says the work is, as written ("Motijheel Thana Dhaka"), for a work DeshMap
 * could not place: the award page's work location, else a tender lot's location. The page then
 * shows what the record says next to "DeshMap could not tell" (review round 1, 9 Dec 2026: the
 * panel said the records do not say where, above a field that said it).
 */
export function writtenLocation(records: { kind: string; detail: Record<string, unknown> }[]): string | null {
  const text = (v: unknown) => (typeof v === 'string' && v.trim() !== '' && !/^(n\/?a|-+|none|\.+)$/i.test(v.trim()) ? v.replace(/\s+/g, ' ').trim() : null);
  for (const r of records) if (r.kind === 'contract') {
    const t = text(r.detail.work_location);
    if (t) return t.slice(0, 200);
  }
  for (const r of records) if (r.kind === 'tender') {
    const lot = r.detail.lot;
    const t = lot && typeof lot === 'object' ? text((lot as Record<string, unknown>).location) : null;
    if (t) return t.slice(0, 200);
  }
  return null;
}

/** Why a work is not placed, when DeshMap knows more than "could not tell" (review round 8). */
export type UnplacedReason = 'not_read_yet' | 'wider_area';

/**
 * From the work's P6 rows: a new tender of the hourly update not read yet ('no_location_yet': the
 * page said "could not tell from the record" beside a title naming the upazila), or a development
 * project whose title names only an area wider than a district ('project_wider_area').
 */
export function unplacedReason(places: { precision: number; evidence: string | null }[]): UnplacedReason | null {
  if (places.some((p) => p.precision < 6)) return null;
  if (places.some((p) => p.evidence === 'no_location_yet')) return 'not_read_yet';
  if (places.some((p) => p.evidence === 'project_wider_area')) return 'wider_area';
  return null;
}

/** A development project's district as its record prints it ("district_as_printed"), else null. */
export function printedDistrict(records: { kind: string; detail: Record<string, unknown> }[]): string | null {
  for (const r of records) {
    const v = r.kind === 'project' ? r.detail.district_as_printed : null;
    if (typeof v === 'string' && v.trim() !== '' && !/^national$/i.test(v.trim())) return v.trim();
  }
  return null;
}

/** Where a development project's places come from: the district its record prints, or its title. */
export type ProjectPlaceSource = 'printed' | 'title';

export function projectPlaceSource(places: { precision: number; evidence: string | null }[]): ProjectPlaceSource | null {
  const areas = places.filter((p) => p.precision >= 3 && p.precision <= 5);
  if (areas.length === 0 || areas.length !== places.filter((p) => p.precision < 6).length) return null;
  if (areas.every((p) => p.evidence === 'project_district')) return 'printed';
  if (areas.every((p) => p.evidence?.startsWith('project_'))) return 'title';
  return null;
}

/** What the caption needs of a drawing (./minimap-data.ts MiniMapDrawing). */
export interface CaptionDrawing {
  precision: number;
  frame: PlaceRef;
  places: PlaceRef[];
}

/**
 * The sentence under the small map: how exact the place drawn is, in plain words ("The exact place
 * of the work has not been published. It is somewhere in Shibganj upazila."). Also the story's
 * "how we know where" when there is nothing more to say (src/components/story/Story.tsx).
 */
export function mapCaption(drawing: CaptionDrawing, lang: Lang, t: Translator, opts: { citizenPin?: boolean; placeSource?: ProjectPlaceSource | null; purchase?: boolean } = {}): string {
  const { citizenPin = false, placeSource = null, purchase = false } = opts;
  const first = drawing.places[0] ?? drawing.frame;
  if (drawing.precision === 1) return t(citizenPin ? 'work.map.caption.pinCitizen' : 'work.map.caption.pin', { place: placeName(first, lang) });
  if (drawing.precision === 2) return t('work.map.caption.line', { place: placeName(first, lang) });
  // A development project's places are the district its record prints, or the places its title
  // names (review round 8): said as that, not as "the work is somewhere in …".
  if (placeSource === 'printed') return t('work.map.caption.project', { place: placeName(first, lang) });
  if (placeSource === 'title') {
    return drawing.places.length > 1
      ? t('work.map.caption.projectTitleMany', { n: drawing.places.length, places: drawing.places.map((p) => placeName(p, lang)).join(', ') })
      : t('work.map.caption.projectTitle', { place: placeName(first, lang, 'in') });
  }
  if (purchase) {
    return drawing.places.length > 1
      ? t('work.map.caption.purchaseMany', { n: drawing.places.length, places: drawing.places.map((p) => placeName(p, lang)).join(', ') })
      : t('work.map.caption.purchase', { place: placeName(first, lang, 'of') });
  }
  if (drawing.places.length > 1) {
    return t('work.map.caption.areaMany', { n: drawing.places.length, places: drawing.places.map((p) => placeName(p, lang)).join(', ') });
  }
  return t('work.map.caption.area', { place: placeName(first, lang, 'of') });
}

/** Why there is no small map at all (no place DeshMap can draw), in one or two sentences. */
export function unplacedSentence(
  w: { purchase?: boolean; unplacedReason?: UnplacedReason | null; officeDistrict?: PlaceRef | null },
  lang: Lang,
  t: Translator,
): string {
  if (w.purchase) return t('work.map.purchase.unplaced');
  const office = w.officeDistrict ?? null;
  if (w.unplacedReason) {
    const first = t(w.unplacedReason === 'not_read_yet' ? 'work.map.unplaced.notReadYet' : 'work.map.unplaced.wider');
    return office ? `${first} ${t('work.map.unplaced.officeIn', { place: placeName(office, lang, 'in') })}` : first;
  }
  return office ? t('work.map.unplaced.office', { place: placeName(office, lang, 'in') }) : t('work.map.unplaced.none');
}
