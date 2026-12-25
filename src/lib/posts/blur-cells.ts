// Which pixels a blur takes and how coarse it is (network step 3, SPEC C17; PLAN §2 g): one rule for
// the phone, which blurs before sending, and the server, which blurs a stored photo (./blur). Pure,
// safe in the browser.
//
// A grid lies over every photo: squares of a fiftieth of its longer side. A mark takes whole squares,
// and its cells are made of whole squares. So what is left of the photo there, after any number of
// marks in any order, is never more than the average of each square. Without the grid, marks that move
// on by a few pixels at a time give up the strip between one and the next, because all else in the
// average is known by then: card 8's review read a telephone number that way.

/** A marked rectangle, in fractions of the photo's width and height (0 to 1). */
export interface BlurRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Marks in one request for a blur on the server. Measured: so many take 0.7 seconds at the size of a face, 4 over the whole photo each. For more, another request. */
export const MAX_MARKS = 50;
/** At most this many cells along the mark's longer side. With 12 a face as large as its mark still showed glasses, a beard and the line of the hair, enough for whoever knows it; with 5 it is a few blots. */
const MAX_CELLS = 5;
/** This many squares along the photo's longer side: in a small mark, cells of a few pixels would hide nothing. */
const SQUARES = 50;

/** What a mark takes of a photo, in whole pixels, and its cells: the i-th across goes from `xs[i]` up to `xs[i + 1]`, and so `ys` down. */
export interface MarkBox {
  left: number;
  top: number;
  width: number;
  height: number;
  xs: readonly number[];
  ys: readonly number[];
}

/** What is left over from turning pixels into fractions and back is no pixel more. */
const ROUNDING = 1e-3;

/** One side of the photo in squares, none smaller than a fiftieth of its longer side. */
function squaresOf(side: number, longSide: number) {
  const count = Math.max(1, Math.floor(side / Math.ceil(longSide / SQUARES)));
  return {
    /** The first pixel of the i-th square; the photo's end for `count`. */
    line: (i: number) => Math.floor((i * side) / count),
    /** The square a pixel is in. */
    of: (pixel: number) => Math.ceil(((pixel + 1) * count) / side) - 1,
  };
}

/** The squares that one side of a mark touches: the first, and the one after the last. */
function touched(from: number, to: number, side: number, longSide: number) {
  const { line, of } = squaresOf(side, longSide);
  const first = Math.min(side - 1, Math.max(0, Math.floor(from * side + ROUNDING)));
  const last = Math.min(side - 1, Math.max(first, Math.ceil(to * side - ROUNDING) - 1));
  return { line, start: of(first), end: of(last) + 1 };
}

/** The lines between cells of `step` squares each; the last cell has what is left. */
function cellLines({ line, start, end }: ReturnType<typeof touched>, step: number): number[] {
  const lines: number[] = [];
  for (let i = start; i < end; i += step) lines.push(line(i));
  return [...lines, line(end)];
}

/** The squares blurred for a mark on a photo of `width` × `height`: every one it touches. Null for a mark with no area on the photo. */
export function markBox({ x, y, w, h }: BlurRect, width: number, height: number): MarkBox | null {
  if (![x, y, w, h].every(Number.isFinite) || !(w > 0 && h > 0 && x < 1 && y < 1 && x + w > 0 && y + h > 0)) return null;
  const long = Math.max(width, height);
  const across = touched(x, x + w, width, long);
  const down = touched(y, y + h, height, long);
  const step = Math.ceil(Math.max(across.end - across.start, down.end - down.start) / MAX_CELLS);
  const [xs, ys] = [cellLines(across, step), cellLines(down, step)];
  return { left: xs[0], top: ys[0], width: xs[xs.length - 1] - xs[0], height: ys[ys.length - 1] - ys[0], xs, ys };
}

/** Makes each cell of the box one colour, the average of its pixels, in a picture `width` pixels wide with `channels` numbers a pixel. */
export function drawCells(data: Uint8Array | Uint8ClampedArray, width: number, channels: number, { xs, ys }: MarkBox): void {
  for (let row = 0; row + 1 < ys.length; row++) {
    for (let col = 0; col + 1 < xs.length; col++) {
      const pixels = (xs[col + 1] - xs[col]) * (ys[row + 1] - ys[row]);
      for (let c = 0; c < channels; c++) {
        let sum = 0;
        for (let y = ys[row]; y < ys[row + 1]; y++) {
          const end = (y * width + xs[col + 1]) * channels;
          for (let i = (y * width + xs[col]) * channels + c; i < end; i += channels) sum += data[i];
        }
        const average = Math.round(sum / pixels);
        for (let y = ys[row]; y < ys[row + 1]; y++) {
          const end = (y * width + xs[col + 1]) * channels;
          for (let i = (y * width + xs[col]) * channels + c; i < end; i += channels) data[i] = average;
        }
      }
    }
  }
}
