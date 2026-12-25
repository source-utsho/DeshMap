// Which pixels a blur takes and how coarse it is (network step 3, SPEC C17; PLAN §2 g): one rule for
// the phone, which blurs before sending, and the server, which blurs a stored photo (./blur). Pure,
// safe in the browser.

/** A marked rectangle, in fractions of the photo's width and height (0 to 1). */
export interface BlurRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Marks in one request for a blur on the server. Measured: so many take 0.7 seconds at the size of a face, 4 over the whole photo each. For more, another request. */
export const MAX_MARKS = 50;
/** At most this many cells along the rectangle's longer side: in a large mark, a finer grid still shows a face. */
const MAX_CELLS = 12;
/** No cell is smaller than this part of the photo's longer side: in a small mark, 12 cells would hide nothing. */
const SMALLEST_CELL = 1 / 50;

/** A rectangle of whole pixels. */
export interface PixelBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** One side of a mark: its first pixel and how many, rounded outwards, inside `side`, grown around the middle to `least`. */
function span(from: number, to: number, side: number, least: number): [start: number, length: number] {
  const start = Math.max(0, Math.floor(from * side));
  const end = Math.min(side, Math.ceil(to * side));
  const length = Math.min(side, Math.max(least, end - start));
  return [Math.min(side - length, Math.max(0, Math.floor((start + end - length) / 2))), length];
}

/**
 * The pixels blurred for a mark on a photo of `width` × `height`: every pixel it touches, and at least
 * one whole cell both ways. A mark of a few pixels would else be a cell of its own size, and many of
 * them side by side would leave a face readable. Null for a mark with no area on the photo.
 */
export function markBox({ x, y, w, h }: BlurRect, width: number, height: number): PixelBox | null {
  if (![x, y, w, h].every(Number.isFinite) || !(w > 0 && h > 0 && x < 1 && y < 1 && x + w > 0 && y + h > 0)) return null;
  const least = Math.ceil(Math.max(width, height) * SMALLEST_CELL);
  const [left, across] = span(x, x + w, width, least);
  const [top, down] = span(y, y + h, height, least);
  return { left, top, width: across, height: down };
}

/** How many cells a rectangle of `width` × `height` pixels is reduced to, in a photo `photoLongSide` pixels long. */
export function blurCells(width: number, height: number, photoLongSide: number): { cols: number; rows: number } {
  const long = Math.max(width, height);
  // `|| 0`: a mark with no size yet (0 / 0) still gets its one cell.
  const cells = (side: number) => Math.max(1, Math.floor(Math.min((side * MAX_CELLS) / long, side / (photoLongSide * SMALLEST_CELL))) || 0);
  return { cols: cells(width), rows: cells(height) };
}
