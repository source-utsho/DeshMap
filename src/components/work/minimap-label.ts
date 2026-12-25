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

/**
 * A spot for each name, in order: its own where no ring is in the way, else the nearest free one,
 * first just above or below a ring. Always whole inside the picture and off every ring; clear of the
 * frame's name, the country inset and the other names too where that can be had. Null when there is
 * no room at all (the caption under the map names the place).
 */
export function placeNames(names: { name: string; x: number; y: number }[], rings: { x: number; y: number }[], frameName: string): (NameSpot | null)[] {
  const placed: NameSpot[] = [];
  const beside = RING_PX / 2 + AIR + NAME_HALF_HEIGHT;
  const corners = (width: number): Rect[] => {
    const h = width * HEIGHT;
    return [
      { left: 0, right: 12 + nameWidth(frameName), top: h - 28, bottom: h },
      { left: width - 62, right: width, top: 0, bottom: 80 },
    ];
  };
  return names.map(({ name, x, y }) => {
    const half = Math.ceil(nameWidth(name) / 2);
    const spot = (sx: number, sy: number, dy = 0): NameSpot => ({ x: sx, y: sy, dy, half });
    const far = (s: NameSpot) => Math.hypot(((s.x - x) / 100) * 326, ((s.y - y) / 100) * 326 * HEIGHT + s.dy);
    const near = rings.flatMap((r) => [spot(x, r.y, -beside), spot(x, r.y, beside)]);
    const grid = [10, 20, 30, 40, 50, 60, 70, 80, 90].flatMap((gy) => [x, 0, 50, 100].map((gx) => spot(gx, gy)));
    const byDistance = (list: NameSpot[]) => list.sort((a, b) => far(a) - far(b));
    const spots = [spot(x, y), ...byDistance(near), ...byDistance(grid)];
    const free = (s: NameSpot, tidy: boolean) =>
      MAP_WIDTHS.every((w) => {
        const box = nameRect(s, w);
        if (box.top < 0 || box.bottom > w * HEIGHT || rings.some((r) => meet(box, ringRect(r, w, AIR)))) return false;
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
