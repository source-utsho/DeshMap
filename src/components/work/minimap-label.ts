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

type Box4 = [left: number, top: number, right: number, bottom: number];
// The box of each outline and of each of its rings, worked out once: most points tried are far from
// the place, and on a coast or a river most rings are far from the point.
const areaBounds = new WeakMap<Outline, { all: Box4; rings: Box4[] }>();
function boundsOfArea(area: Outline): { all: Box4; rings: Box4[] } {
  let b = areaBounds.get(area);
  if (!b) {
    const rings = area.map((ring) => {
      const r: Box4 = [Infinity, Infinity, -Infinity, -Infinity];
      for (const [x, y] of ring) {
        if (x < r[0]) r[0] = x;
        if (y < r[1]) r[1] = y;
        if (x > r[2]) r[2] = x;
        if (y > r[3]) r[3] = y;
      }
      return r;
    });
    const all: Box4 = [Infinity, Infinity, -Infinity, -Infinity];
    for (const r of rings) [all[0], all[1], all[2], all[3]] = [Math.min(all[0], r[0]), Math.min(all[1], r[1]), Math.max(all[2], r[2]), Math.max(all[3], r[3])];
    b = { all, rings };
    areaBounds.set(area, b);
  }
  return b;
}

/**
 * Inside by the even-odd rule over every ring: a hole is a hole whichever way it is wound, and where
 * two parts overlap the point counts as outside. The SVG fills by nonzero, which shades at least as
 * much, so "inside" here is never ground the map leaves blank.
 */
export function inArea(x: number, y: number, area: Outline): boolean {
  const { all, rings } = boundsOfArea(area);
  if (x < all[0] || x > all[2] || y < all[1] || y > all[3]) return false;
  let inside = false;
  for (let k = 0; k < area.length; k++) {
    // A point outside a ring's box is outside that ring: the ring crosses its rightward ray an even
    // number of times (or not at all), so the ring cannot change the answer.
    const b = rings[k];
    if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
    const ring = area[k];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** The points a name is read by: 9 across its letters (less its padding) × its middle and 5 px above and below. */
export const NAME_POINTS = 27;

/**
 * How a name's box, in a picture `width` pixels wide, lies on the shaded areas: whether its middle
 * is inside its own area, how many of its NAME_POINTS points are on its own area, and the most of
 * them on any one other shaded area of the map.
 */
export function nameOnAreas(box: Rect, width: number, own: Outline, others: readonly Outline[] = []): { middle: boolean; own: number; other: number } {
  const h = width * HEIGHT;
  const cy = (box.top + box.bottom) / 2;
  const pts: [number, number][] = [];
  for (let i = 0; i < 9; i++) {
    const px = box.left + 2 + ((box.right - box.left - 4) * i) / 8;
    for (const py of [cy - 5, cy, cy + 5]) pts.push([(px / width) * 100, (py / h) * 100]);
  }
  const count = (area: Outline) => pts.filter(([px, py]) => inArea(px, py, area)).length;
  return {
    middle: inArea((((box.left + box.right) / 2) / width) * 100, (cy / h) * 100, own),
    own: count(own),
    other: others.reduce((most, o) => Math.max(most, count(o)), 0),
  };
}

/**
 * A spot for each name, in order. Its own spot (the label point, where the map without a ring puts
 * it) is kept whenever no ring is in its way, with no test of its shape: a map with a ring is not
 * stricter than one without, and like every small map it may let a name wider than its place spill
 * over the unshaded ground round it. A name a ring is in the way of moves only to a spot where, at
 * every width in MAP_WIDTHS, the middle of the name is inside its own shaded area (a reader ties a
 * name to the shaded ground under its middle) and no other shaded area of the map holds more of
 * the name's points than its own does (on a map of two places a name never reads as the other's).
 * Unshaded ground does not count: it carries no shade and no name. Of those spots it takes the one
 * with the most of the name on its own area at the narrowest width that matters (the least count
 * over all widths), then the nearer, then the first in the list (deterministic). Every spot is whole
 * inside the picture and off every ring with air; a moved one is also clear of the frame's name, the
 * country inset and every other name (each kept at its own spot, wherever it is in the list, and
 * those moved before it). The result does not depend on the order of `names`. Null when no spot
 * passes: the caption under the map names the place. A name is never moved to a spot whose middle
 * is off its area, nor onto another name.
 * `shaded`: every shaded area of the map, the names' own among them (told apart by identity).
 */
export function placeNames(
  names: { name: string; x: number; y: number; area: Outline }[],
  rings: { x: number; y: number }[],
  frameName: string,
  shaded: readonly Outline[] = names.map((n) => n.area),
): (NameSpot | null)[] {
  const beside = RING_PX / 2 + AIR + NAME_HALF_HEIGHT;
  const corners = (width: number): Rect[] => {
    const h = width * HEIGHT;
    return [
      { left: 0, right: 12 + nameWidth(frameName), top: h - 28, bottom: h },
      { left: width - 62, right: width, top: 0, bottom: 80 },
    ];
  };
  const inPicture = (s: NameSpot) =>
    MAP_WIDTHS.every((w) => {
      const box = nameRect(s, w);
      return box.top >= 0 && box.bottom <= w * HEIGHT && !rings.some((r) => meet(box, ringRect(r, w, AIR)));
    });
  // First the names that keep their own spot: that depends on the rings alone, and every moved name
  // must keep clear of them, whichever comes first in the list. The own spot is kept only when it is
  // whole inside the picture. Label points lie outside the 11 px band along the top and bottom edges
  // (half a line) because of the frame's padding (FRAME_PAD, 7% of the height: 12 px at the
  // narrowest width), so the edge test never drops a name the map without a ring shows.
  const kept = names.map(({ name, x, y }): NameSpot | null => {
    const own = { x, y, dy: 0, half: Math.ceil(nameWidth(name) / 2) };
    return inPicture(own) ? own : null;
  });
  const placed = kept.filter((s): s is NameSpot => s !== null);
  const result = [...kept];
  // The names that move go in an order of their own (by name, then position), so that the spots do
  // not depend on the order the names were given in.
  const movers = names
    .map((n, i) => ({ n, i }))
    .filter(({ i }) => !kept[i])
    .sort((a, b) => (a.n.name < b.n.name ? -1 : a.n.name > b.n.name ? 1 : a.n.x - b.n.x || a.n.y - b.n.y || a.i - b.i));
  for (const { n, i } of movers) {
    const found = moveName(n);
    if (found) placed.push(found);
    result[i] = found;
  }
  return result;

  function moveName({ name, x, y, area }: { name: string; x: number; y: number; area: Outline }): NameSpot | null {
    const half = Math.ceil(nameWidth(name) / 2);
    const spot = (sx: number, sy: number, dy = 0): NameSpot => ({ x: sx, y: sy, dy, half });
    const far = (s: NameSpot) => Math.hypot(((s.x - x) / 100) * 326, ((s.y - y) / 100) * 326 * HEIGHT + s.dy);
    const near = rings.flatMap((r) => [-6, -3, 0, 3, 6].flatMap((dx) => [spot(x + dx, r.y, -beside), spot(x + dx, r.y, beside)]));
    // A place is often small on the map, so the spots off a ring are close together: a line at a
    // time up and down from the name's own spot, then every 5% of the picture.
    const steps = [1, 2, 3, 4, 5, 6].flatMap((k) => [spot(x, y, -k * NAME_HALF_HEIGHT), spot(x, y, k * NAME_HALF_HEIGHT)]);
    const grid = Array.from({ length: 19 }, (_, i) => 5 + i * 5).flatMap((gy) => Array.from({ length: 21 }, (_, j) => spot(j * 5, gy)));
    const others = shaded.filter((o) => o !== area);
    const clear = (s: NameSpot) => MAP_WIDTHS.every((w) => ![...corners(w), ...placed.map((p) => nameRect(p, w))].some((o) => meet(nameRect(s, w), o)));
    // The least count of the name's points on its own area over all widths, or -1 where it may not go.
    // `floor`: the best count so far; a spot that cannot beat it is turned away as soon as that shows.
    const score = (s: NameSpot, floor: number) => {
      // The middle first, at every width: it alone turns most spots away, and costs one point each.
      const middleOn = MAP_WIDTHS.every((w) => {
        const b = nameRect(s, w);
        return inArea((((b.left + b.right) / 2) / w) * 100, (((b.top + b.bottom) / 2) / (w * HEIGHT)) * 100, area);
      });
      if (!middleOn) return -1;
      let least = NAME_POINTS;
      for (const w of MAP_WIDTHS) {
        const on = nameOnAreas(nameRect(s, w), w, area, others);
        if (on.other > on.own || on.own <= floor) return -1;
        least = Math.min(least, on.own);
      }
      return least;
    };
    // Nearest first, so the first spot with the whole name on its area ends the search.
    const moved = [...near, ...steps, ...grid].map((s, i) => ({ s, i, d: far(s) })).sort((a, b) => a.d - b.d || a.i - b.i);
    // Only a clean spot: two names printed over each other are worse than one left to the caption.
    let best: { s: NameSpot; n: number } | null = null;
    for (const { s } of moved) {
      if (!inPicture(s) || !clear(s)) continue;
      const n = score(s, best?.n ?? -1);
      if (n > (best?.n ?? -1)) best = { s, n };
      if (n === NAME_POINTS) break;
    }
    return best?.s ?? null;
  }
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
