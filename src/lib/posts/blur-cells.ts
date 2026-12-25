// How coarse a blur is (network step 3, SPEC C17; PLAN §2 g): one rule for the phone, which blurs
// before sending, and the server, which blurs a stored photo (./blur). Pure, safe in the browser.

/** A marked rectangle, in fractions of the photo's width and height (0 to 1). */
export interface BlurRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** At most this many cells along the rectangle's longer side: in a large mark, a finer grid still shows a face. */
const MAX_CELLS = 12;
/** No cell is smaller than this part of the photo's longer side: in a small mark, 12 cells would hide nothing. */
const SMALLEST_CELL = 1 / 50;

/** How many cells a rectangle of `width` × `height` pixels is reduced to, in a photo `photoLongSide` pixels long. */
export function blurCells(width: number, height: number, photoLongSide: number): { cols: number; rows: number } {
  const long = Math.max(width, height);
  // `|| 0`: a mark with no size yet (0 / 0) still gets its one cell.
  const cells = (side: number) => Math.max(1, Math.floor(Math.min((side * MAX_CELLS) / long, side / (photoLongSide * SMALLEST_CELL))) || 0);
  return { cols: cells(width), rows: cells(height) };
}
