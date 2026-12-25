// Where the shaded places' names go on a small map that also has "about here" rings
// (docs/specs/about-here). The ring is the list's point and never moves, so the name gives way. The
// picture is as wide as the page lets it be while the letters and the ring keep their size, so a
// spot must hold at every width. Used only when a ring is drawn: any other map is as it was. Pure.

/** The ring's width on every screen, in CSS pixels. */
export const RING_PX = 18;
/** The picture's widths from the narrowest phone to the page's full column, and its shape (8:5). */
export const MAP_WIDTHS = [280, 300, 326, 360, 400, 450, 500, 560, 600, 640, 700] as const;
const HEIGHT = 5 / 8;
/** Half a line of `text-small`. */
export const NAME_HALF_HEIGHT = 11;
const AIR = 2;

/** A spot in percent of the picture, plus pixels downwards. */
export interface NameSpot {
  x: number;
  y: number;
  dy: number;
  /** Half the name's width in pixels, on the wide side: the name is kept this far from both edges. */
  half: number;
}

interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The name's width at 14 px semibold, on the wide side (no browser measures it on the server). */
export function nameWidth(name: string): number {
  let w = 0;
  for (const c of name) w += /\p{M}/u.test(c) ? 5.5 : /[\s.,()’'-]/.test(c) ? 5.5 : /[mwMW]/.test(c) ? 13 : /[A-Z]/.test(c) ? 11 : /[a-z0-9]/.test(c) ? 9 : 12;
  return w + 4;
}

/** The name's box in a picture `width` pixels wide: what nameStyle() draws. */
export function nameRect(s: NameSpot, width: number): Rect {
  const lo = Math.min(width / 2, s.half);
  const cx = Math.max(lo, Math.min((s.x / 100) * width, width - lo));
  const cy = (s.y / 100) * width * HEIGHT + s.dy;
  return { left: cx - s.half, right: cx + s.half, top: cy - NAME_HALF_HEIGHT, bottom: cy + NAME_HALF_HEIGHT };
}

export function nameStyle(s: NameSpot): { left: string; top: string } {
  const lo = `min(50%, ${s.half}px)`;
  return { left: `clamp(${lo}, ${s.x}%, calc(100% - ${lo}))`, top: `calc(${s.y}% + ${s.dy}px)` };
}

export function ringRect(ring: { x: number; y: number }, width: number, air = 0): Rect {
  const [cx, cy, r] = [(ring.x / 100) * width, (ring.y / 100) * width * HEIGHT, RING_PX / 2 + air];
  return { left: cx - r, right: cx + r, top: cy - r, bottom: cy + r };
}

const meet = (a: Rect, b: Rect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** A place's shaded area in percent of the picture: its rings, outer ones and holes alike. */
export type Outline = readonly (readonly (readonly [number, number])[])[];

/**
 * The rings of a path made by pathOf() ("M12 30l3-2 4 5z", whole units of a `width`×`height` box),
 * in percent of the box: the very ground the SVG shades. Anything else in the path gives no outline
 * at all, so a name that needs one is left out rather than put on ground nobody checked.
 */
export function outlineOf(d: string, width: number, height: number): Outline {
  const rings: [number, number][][] = [];
  const tokens = d.match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? [];
  let ring: [number, number][] | null = null;
  let cmd = '';
  let at: [number, number] = [0, 0];
  for (let i = 0; i < tokens.length; ) {
    const tk = tokens[i];
    if (/[A-Za-z]/.test(tk)) {
      if (tk !== 'M' && tk !== 'l' && tk !== 'z') return [];
      i++;
      cmd = tk;
      if (tk === 'z') {
        if (!ring) return [];
        if (ring.length >= 3) rings.push(ring);
        ring = null;
      }
      continue;
    }
    const a = Number(tk);
    const b = Number(tokens[i + 1]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return [];
    if (cmd === 'M' && !ring) {
      at = [a, b];
      ring = [at];
      cmd = 'l';
    } else if (cmd === 'l' && ring) {
      at = [at[0] + a, at[1] + b];
      ring.push(at);
    } else return [];
    i += 2;
  }
  if (ring) return []; // an open line is no area
  return rings.map((r) => r.map(([x, y]) => [(x / width) * 100, (y / height) * 100] as const));
}

/**
 * Inside by the even-odd rule over every ring: a hole is a hole whichever way it is wound, and where
 * two parts overlap the point counts as outside. The SVG fills by nonzero, which shades at least as
 * much, so "inside" here is never ground the map leaves blank.
 */
export function inArea(x: number, y: number, area: Outline): boolean {
  let inside = false;
  for (const ring of area) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** The share of a name's letters that must lie on its own shaded area. */
export const ON_AREA_SHARE = 0.5;

/**
 * Whether a name's box, in a picture `width` pixels wide, sits on its own place. Both must hold:
 * the middle of the name is inside the shaded area, and at least ON_AREA_SHARE of 27 points spread
 * over its letters (9 across the name less its padding, at the letters' middle and 5 px above and
 * below) are inside. The middle alone lets a long name beside a narrow place hang mostly over the
 * neighbour; a share alone lets a name sit across the boundary with its middle on the neighbour.
 * Measured over 118 upazilas and 7,079 ring points (docs/handoff/100): with both, no name lies
 * wholly off its place or mostly over another; the price is that most upazila names, wider than
 * their upazila on a phone, are left out of a map with a ring (84% there).
 */
export function onArea(box: Rect, width: number, area: Outline): boolean {
  const h = width * HEIGHT;
  const at = (px: number, py: number) => inArea((px / width) * 100, (py / h) * 100, area);
  const cy = (box.top + box.bottom) / 2;
  if (!at((box.left + box.right) / 2, cy)) return false;
  let inside = 0;
  for (let i = 0; i < 9; i++) {
    const px = box.left + 2 + ((box.right - box.left - 4) * i) / 8;
    for (const py of [cy - 5, cy, cy + 5]) if (at(px, py)) inside++;
  }
  return inside >= ON_AREA_SHARE * 27;
}

/**
 * A spot for each name, in order: its own where no ring is in the way, else the nearest free one,
 * first just above or below a ring. Every spot lies on the name's own shaded area at every width
 * (onArea): a name on a neighbour's ground would say something false. It is always whole inside the
 * picture and off every ring; clear of the frame's name, the country inset and the other names too
 * where that can be had. Null when no spot on its area is free (the caption under the map names the
 * place): never a spot off the area.
 */
export function placeNames(names: { name: string; x: number; y: number; area: Outline }[], rings: { x: number; y: number }[], frameName: string): (NameSpot | null)[] {
  const placed: NameSpot[] = [];
  const beside = RING_PX / 2 + AIR + NAME_HALF_HEIGHT;
  const corners = (width: number): Rect[] => {
    const h = width * HEIGHT;
    return [
      { left: 0, right: 12 + nameWidth(frameName), top: h - 28, bottom: h },
      { left: width - 62, right: width, top: 0, bottom: 80 },
    ];
  };
  return names.map(({ name, x, y, area }) => {
    const half = Math.ceil(nameWidth(name) / 2);
    const spot = (sx: number, sy: number, dy = 0): NameSpot => ({ x: sx, y: sy, dy, half });
    const far = (s: NameSpot) => Math.hypot(((s.x - x) / 100) * 326, ((s.y - y) / 100) * 326 * HEIGHT + s.dy);
    const near = rings.flatMap((r) => [-6, -3, 0, 3, 6].flatMap((dx) => [spot(x + dx, r.y, -beside), spot(x + dx, r.y, beside)]));
    // A place is often small on the map, so the spots off a ring are close together: a line at a
    // time up and down from the name's own spot, then every 5% of the picture.
    const steps = [1, 2, 3, 4, 5, 6].flatMap((k) => [spot(x, y, -k * NAME_HALF_HEIGHT), spot(x, y, k * NAME_HALF_HEIGHT)]);
    const grid = Array.from({ length: 19 }, (_, i) => 5 + i * 5).flatMap((gy) => Array.from({ length: 21 }, (_, j) => spot(j * 5, gy)));
    const byDistance = (list: NameSpot[]) => list.sort((a, b) => far(a) - far(b));
    const spots = [spot(x, y), ...byDistance(near), ...byDistance([...steps, ...grid])];
    const free = (s: NameSpot, tidy: boolean) =>
      MAP_WIDTHS.every((w) => {
        const box = nameRect(s, w);
        if (box.top < 0 || box.bottom > w * HEIGHT || rings.some((r) => meet(box, ringRect(r, w, AIR)))) return false;
        if (!onArea(box, w, area)) return false;
        return !tidy || ![...corners(w), ...placed.map((p) => nameRect(p, w))].some((o) => meet(box, o));
      });
    const found = spots.find((s) => free(s, true)) ?? spots.find((s) => free(s, false)) ?? null;
    if (found) placed.push(found);
    return found;
  });
}

/**
 * The width of the 1 km disc round a ring, as CSS, for a radius in units of a box `box` wide: its
 * true size where that is larger than the ring, else nothing. On a map where a kilometre is smaller
 * than the ring, the ring alone is the honest picture; the disc is never made larger than it is.
 */
export function discWidth(r: number, box: number): string {
  const pct = `${Math.round(((2 * r) / box) * 100_000) / 1000}%`;
  return `min(${pct}, max(0px, (${pct} - ${RING_PX}px) * 9999))`;
}
