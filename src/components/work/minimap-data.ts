// What the mini-map draws for a work, read through the data layer. The frame (a place and the
// outlines of the places inside it) is the same for every work in that place, so its drawing is
// kept in memory until the next rebuild of `pub` (src/lib/data/memo.ts): after the first work of
// an upazila, its map costs nothing.
//
// Location honesty (CLAUDE.md): a pin only for P1, a line only for P2, both from the work's own
// geometry; P3-P5 shade the place and draw no mark; P6 draws no map at all.

import 'server-only';
import { getPlace, getPlaceChildren, getPlaceOutline, type PlaceDetail, type WorkFull } from '@/lib/data';
import { memo } from '@/lib/data/memo';
import type { PlaceRef } from '@/lib/data/types';
import type { Precision } from '@/lib/i18n/glossary';
import { boundsOf, fitProjection, FRAME_PAD, holdPoints, MAP_BOX, parseGeometry, pathOf, pointsOf, toPercent, type Bounds, type Position, type Projection } from './minimap';

export interface MiniMapDrawing {
  precision: Precision;
  frame: PlaceRef;
  /** The frame's outline (land) and the outlines of the places inside it (hairlines). */
  framePath: string;
  childrenPath: string;
  /** P3-P5: the places the work is somewhere in, shaded. */
  areas: { place: PlaceRef; path: string; label: { left: string; top: string } | null }[];
  /** P2: the road. */
  lines: string[];
  /**
   * P2: every line is a road found by its name in the title (method 9, basis `named`), drawn
   * lighter than a road the record gives, with words that say so (docs/DESIGN.md "Road lines").
   */
  roadNamed?: boolean;
  /** P1: the exact sites. */
  pins: { left: string; top: string }[];
  /** Where the frame is in Bangladesh. */
  inset: { width: number; height: number; country: string; here: string } | null;
  /** The places the work is in (for the caption): the shaded areas, or the places of the pins and lines. */
  places: PlaceRef[];
  /** P1: the union the record's title names when the pin lies in another (review round 5). */
  named?: PlaceRef | null;
  /** What the drawing was fitted to, so a place can be put on it later (markAt, the place hint). */
  fit?: { bounds: Bounds; width: number; height: number };
}

const ref = (p: PlaceDetail): PlaceRef => ({ placeId: p.placeId, tier: p.tier, nameBn: p.nameBn, nameEn: p.nameEn, slug: p.slug });

interface FrameDrawing {
  bounds: Bounds;
  framePath: string;
  childrenPath: string;
}

export interface Box {
  width: number;
  height: number;
}

function projectionFor(bounds: Bounds, box: Box): Projection {
  return fitProjection(bounds, box.width, box.height, FRAME_PAD);
}

/** The outline of a frame and its children, projected once and remembered. */
async function frameDrawing(frame: PlaceDetail, box: Box): Promise<FrameDrawing | null> {
  return memo(`minimap-frame:${frame.placeId}:${box.width}x${box.height}`, () => drawFrame(frame, box));
}

/** Not remembered when it must hold points of its own: those are one work's, not the place's. */
async function drawFrame(frame: PlaceDetail, box: Box, hold: readonly Position[] = []): Promise<FrameDrawing | null> {
  const coarse = frame.tier === 'national' || frame.tier === 'division';
  const detail = coarse ? 'z6' : 'z9';
  const own = parseGeometry(await getPlaceOutline(frame.placeId, detail));
  const children = await getPlaceChildren(frame.placeId);
  const childShapes = (await Promise.all(children.map((c) => getPlaceOutline(c.placeId, detail)))).map(parseGeometry);
  const land = boundsOf([own]) ?? boundsOf(childShapes);
  if (!land) return null;
  const bounds = holdPoints(land, hold);
  const proj = projectionFor(bounds, box);
  return {
    bounds,
    framePath: pathOf(own, proj, 0.5),
    childrenPath: childShapes.map((g) => pathOf(g, proj, 0.6)).join(''),
  };
}

const INSET = { width: 54, height: 72 };

/** Bangladesh, small, with one place filled: where on the country this is. */
async function insetDrawing(highlight: PlaceDetail): Promise<MiniMapDrawing['inset']> {
  return memo(`minimap-inset:${highlight.placeId}`, async () => {
    const country = parseGeometry(await getPlaceOutline('BD', 'z6'));
    const here = parseGeometry(await getPlaceOutline(highlight.placeId, 'z6'));
    const bounds = boundsOf([country]);
    if (!country || !here || !bounds) return null;
    const proj = fitProjection(bounds, INSET.width, INSET.height, 0.04);
    return { ...INSET, country: pathOf(country, proj, 0.4), here: pathOf(here, proj, 0.3) };
  });
}

/** The place a work's place is drawn inside: an upazila for pins, roads and unions; a district for upazilas; a division for districts. */
async function frameOf(place: PlaceDetail, precision: Precision): Promise<PlaceDetail | null> {
  const parent = place.parentId ? await getPlace(place.parentId) : null;
  if (precision <= 2) {
    if (place.tier === 'union' || place.tier === 'pourashava') return parent;
    return place.tier === 'upazila' || place.tier === 'city_corporation' ? place : parent;
  }
  return parent;
}

/** The smallest frame holding all of them: the same frame, else their district, their division, the country. */
async function commonFrame(frames: PlaceDetail[]): Promise<PlaceDetail | null> {
  if (frames.length === 0) return null;
  if (frames.every((f) => f.placeId === frames[0].placeId)) return frames[0];
  for (const key of ['districtId', 'divisionId'] as const) {
    const ids = new Set(frames.map((f) => (f.tier === (key === 'districtId' ? 'district' : 'division') ? f.placeId : f[key])));
    if (ids.size === 1) {
      const [id] = ids;
      if (id) return getPlace(id);
    }
  }
  return getPlace('BD');
}

/**
 * What the map of a work draws, in a box of the given size (the work page's, or a share card's).
 * `hold`: the points of its "about here" markers, which may lie up to 2 km outside its union: the
 * frame grows to hold them. They are not drawn here (MiniMap `about`), and the work's shading stays.
 */
export async function miniMapDrawing(work: Pick<WorkFull, 'bestPrecision' | 'places'>, box: Box = MAP_BOX, hold: readonly Position[] = []): Promise<MiniMapDrawing | null> {
  const precision = work.bestPrecision;
  if (precision === 6) return null;
  const rows = work.places.filter((p) => p.precision === precision && p.place);
  if (rows.length === 0) return null;

  const placeIds = [...new Set(rows.map((r) => r.place!.placeId))];
  const places = (await Promise.all(placeIds.map((id) => getPlace(id)))).filter((p): p is PlaceDetail => p !== null);
  if (places.length === 0) return null;
  const frames = (await Promise.all(places.map((p) => frameOf(p, precision)))).filter((p): p is PlaceDetail => p !== null);
  const frame = await commonFrame(frames);
  if (!frame) return null;
  const usual = await frameDrawing(frame, box);
  if (!usual) return null;
  const drawing = holdPoints(usual.bounds, hold) === usual.bounds ? usual : ((await drawFrame(frame, box, hold)) ?? usual);
  const proj = projectionFor(drawing.bounds, box);

  let areas: MiniMapDrawing['areas'] = [];
  const lines: string[] = [];
  const pins: MiniMapDrawing['pins'] = [];
  if (precision <= 2) {
    for (const row of rows) {
      if (!row.geometry) continue;
      if (precision === 2) {
        const d = pathOf(row.geometry, proj, 0.4);
        if (d) lines.push(d);
      } else {
        for (const p of pointsOf(row.geometry, proj)) pins.push(toPercent(p, proj));
      }
    }
  } else {
    const detail = precision === 5 ? 'z6' : 'z9';
    const shapes = await Promise.all(places.map((p) => getPlaceOutline(p.placeId, detail)));
    areas = places.map((p, i) => ({
      place: ref(p),
      path: pathOf(parseGeometry(shapes[i]), proj, 0.5),
      // The label point is inside the outline (pub.place.centre): a place for words, never a pin.
      label: p.centre && places.length <= 3 ? toPercent(proj.project(p.centre), proj) : null,
    }));
  }

  // The inset fills the district the work is in (a division frame: the division; the country: nothing).
  const districtId = frame.tier === 'district' ? frame.placeId : frame.districtId;
  const highlightId = precision === 5 && places.length === 1 ? places[0].placeId : (districtId ?? (frame.tier === 'division' ? frame.placeId : null));
  const highlight = highlightId ? await getPlace(highlightId) : null;
  const inset = highlight ? await insetDrawing(highlight) : null;

  return {
    precision,
    frame: ref(frame),
    framePath: drawing.framePath,
    childrenPath: drawing.childrenPath,
    areas: areas.filter((a) => a.path),
    lines,
    roadNamed: precision === 2 && lines.length > 0 && rows.every((r) => !r.geometry || r.basis === 'named'),
    pins,
    inset,
    places: places.map(ref),
    named: precision === 1 ? (rows.find((r) => r.namedPlace)?.namedPlace ?? null) : null,
    fit: { bounds: drawing.bounds, width: box.width, height: box.height },
  };
}

/**
 * A place among its neighbours, for a place's share card: the place shaded inside its parent (an
 * upazila in its district, a district in its division); a division or the country is drawn with
 * its own parts and nothing shaded.
 */
export async function placeDrawing(placeId: string, box: Box): Promise<MiniMapDrawing | null> {
  const place = await getPlace(placeId);
  if (!place) return null;
  const whole = place.tier === 'national' || place.tier === 'division';
  const frame = whole ? place : place.parentId ? await getPlace(place.parentId) : null;
  if (!frame) return null;
  const drawing = await frameDrawing(frame, box);
  if (!drawing) return null;
  const proj = projectionFor(drawing.bounds, box);
  const areas: MiniMapDrawing['areas'] = [];
  if (!whole) {
    const shape = parseGeometry(await getPlaceOutline(place.placeId, place.tier === 'district' ? 'z6' : 'z9'));
    const path = pathOf(shape, proj, 0.5);
    if (path) areas.push({ place: ref(place), path, label: null });
  }
  const districtId = place.tier === 'district' ? place.placeId : place.districtId;
  const highlight = districtId ? await getPlace(districtId) : place.tier === 'division' ? place : null;
  return {
    precision: 4,
    frame: ref(frame),
    framePath: drawing.framePath,
    childrenPath: drawing.childrenPath,
    areas,
    lines: [],
    pins: [],
    inset: highlight ? await insetDrawing(highlight) : null,
    places: [ref(place)],
  };
}
