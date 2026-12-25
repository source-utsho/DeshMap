// The blur a member puts on their own photo (docs/specs/network-3-posts, C17; PLAN §2 g): the pixels, and
// where a mark goes when a finger draws it or a key moves it. Which squares a mark takes and how coarse its
// cells are is one rule for the phone and the server, `markBox` and `drawCells` (src/lib/posts/blur-cells.ts).
// All but the last two functions work without a browser.

import { drawCells, markBox, type BlurRect, type MarkBox } from '@/lib/posts/blur-cells';

export interface Size {
  width: number;
  height: number;
}

/** A place on the photo as it is shown, in CSS pixels from its corner. */
export interface Spot {
  x: number;
  y: number;
}

/* ───────────── the pixels ───────────── */

/** Four numbers a pixel, as a canvas has them; the fourth is how solid it is, and stays. */
const CHANNELS = 4;
const COLOURS = 3;

/** One line of the box, twice a running mean over `2 * r + 1` pixels. At its ends its last pixel goes on. */
function softenLine(data: Uint8ClampedArray, from: number, step: number, line: Float32Array, r: number): void {
  const last = line.length - 1;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i <= last; i++) line[i] = data[from + i * step];
    let sum = line[0] * (r + 1);
    for (let i = 1; i <= r; i++) sum += line[Math.min(i, last)];
    for (let i = 0; i <= last; i++) {
      data[from + i * step] = Math.round(sum / (2 * r + 1));
      sum += line[Math.min(i + r + 1, last)] - line[Math.max(i - r, 0)];
    }
  }
}

/** Softens the edges between the cells of a box. It reads nothing outside the box, so it adds nothing. */
function soften(data: Uint8ClampedArray, width: number, { left, top, xs, ys, ...box }: MarkBox): void {
  // One cell alone has no edges.
  if (xs.length === 2 && ys.length === 2) return;
  // As soft as on the server (src/lib/posts/blur.ts): a quarter of a cell, which two running means of this reach give.
  const r = Math.max(1, Math.round((Math.max(xs[1] - xs[0], ys[1] - ys[0]) / 4) * 1.22));
  const [row, column] = [new Float32Array(box.width), new Float32Array(box.height)];
  for (let c = 0; c < COLOURS; c++) {
    for (let y = 0; y < box.height; y++) softenLine(data, ((top + y) * width + left) * CHANNELS + c, CHANNELS, row, r);
    for (let x = 0; x < box.width; x++) softenLine(data, (top * width + left + x) * CHANNELS + c, width * CHANNELS, column, r);
  }
}

/**
 * Blurs the marks of a picture for good, one after the other on the same pixels: read from the clear
 * picture, a small mark inside a large one would bring detail back. A mark with no part of the photo is passed by.
 */
export function blurPixels(data: Uint8ClampedArray, photo: Size, marks: readonly BlurRect[]): void {
  for (const mark of marks) {
    const box = markBox(mark, photo.width, photo.height);
    if (!box) continue;
    drawCells(data, photo.width, CHANNELS, box);
    soften(data, photo.width, box);
  }
}

/* ───────────── where a mark goes ───────────── */

/** As wide and as high as a finger, in CSS pixels. */
export const FINGER = 44;

const asMark = (left: number, top: number, right: number, bottom: number, { width, height }: Size): BlurRect => ({ x: left / width, y: top / height, w: (right - left) / width, h: (bottom - top) / height });

/** A mark as large as what is blurred for it, the box of `markBox`: that is what the member sees. Taken again, also by the server, it is the same. */
export function boxed(mark: BlurRect, photo: Size): BlurRect | null {
  const box = markBox(mark, photo.width, photo.height);
  return box && asMark(box.left, box.top, box.left + box.width, box.top + box.height, photo);
}

/** One side of a mark between two places: a finger at least, and whole inside the photo. */
function side(a: number, b: number, length: number): { from: number; size: number } {
  const [lo, hi] = [Math.min(a, b), Math.max(a, b)].map((at) => Math.min(length, Math.max(0, at)));
  const size = Math.min(length, Math.max(FINGER, hi - lo));
  return { from: Math.min(length - size, Math.max(0, (lo + hi - size) / 2)), size };
}

/** The mark between where a finger came down and where it is, on a photo shown at this size; a tap marks a part as large as a finger. */
export function markBetween(a: Spot, b: Spot, shown: Size, photo: Size): BlurRect | null {
  const [across, down] = [side(a.x, b.x, shown.width), side(a.y, b.y, shown.height)];
  return boxed({ x: across.from / shown.width, y: down.from / shown.height, w: across.size / shown.width, h: down.size / shown.height }, photo);
}

/** The lines of the photo's squares along one side: the one before a line, and the one after it. */
function lines(photo: Size, way: 'width' | 'height') {
  const pixel = (at: number): MarkBox =>
    markBox({ x: way === 'width' ? at / photo.width : 0, y: way === 'height' ? at / photo.height : 0, w: 1 / photo.width, h: 1 / photo.height }, photo.width, photo.height)!;
  return { before: (at: number) => at - pixel(at - 1)[way], after: (at: number) => at + pixel(at)[way] };
}

/** The four edges of a mark in pixels of the photo. */
function edges(mark: BlurRect, photo: Size) {
  const { left, top, width, height } = markBox(mark, photo.width, photo.height)!;
  return { left, top, right: left + width, bottom: top + height };
}

/** The mark one square further: -1, 0 or 1 across and down. At the photo's edge it stays where it is. */
export function moved(mark: BlurRect, dx: number, dy: number, photo: Size): BlurRect {
  const step = (from: number, to: number, way: 'width' | 'height', d: number) => {
    const { before, after } = lines(photo, way);
    if (d > 0 && to < photo[way]) return [after(from), after(to)];
    return d < 0 && from > 0 ? [before(from), before(to)] : [from, to];
  };
  const { left, top, right, bottom } = edges(mark, photo);
  const [across, down] = [step(left, right, 'width', dx), step(top, bottom, 'height', dy)];
  return asMark(across[0], down[0], across[1], down[1], photo);
}

/** The mark larger (1) or smaller (-1) by one square on every side, inside the photo and never smaller than a finger. */
export function resized(mark: BlurRect, by: 1 | -1, shown: Size, photo: Size): BlurRect {
  const step = (from: number, to: number, way: 'width' | 'height') => {
    const { before, after } = lines(photo, way);
    if (by > 0) return [from > 0 ? before(from) : from, to < photo[way] ? after(to) : to];
    const smaller = [after(from), before(to)];
    return (smaller[1] - smaller[0]) * shown[way] >= FINGER * photo[way] ? smaller : [from, to];
  };
  const { left, top, right, bottom } = edges(mark, photo);
  const [across, down] = [step(left, right, 'width'), step(top, bottom, 'height')];
  return asMark(across[0], down[0], across[1], down[1], photo);
}

/** A mark in the middle, about the size of a face, for somebody who does not draw one. It goes on a little where others lie already. */
export function middleMark(shown: Size, photo: Size, marks: readonly BlurRect[]): BlurRect | null {
  const half = Math.max(FINGER, Math.min(shown.width, shown.height) / 4) / 2;
  const middle = { x: shown.width / 2, y: shown.height / 2 };
  let mark = markBetween({ x: middle.x - half, y: middle.y - half }, { x: middle.x + half, y: middle.y + half }, shown, photo);
  while (mark && marks.some((other) => JSON.stringify(other) === JSON.stringify(mark))) {
    const next = moved(moved(mark, 1, 1, photo), 1, 1, photo);
    if (JSON.stringify(next) === JSON.stringify(mark)) break;
    mark = next;
  }
  return mark;
}

/* ───────────── in the browser ───────────── */

/** The pixels of a picture: one on the phone, or one at an address of DeshMap's. Rejects when it does not come. */
export async function readPicture(picture: Blob | string): Promise<ImageData> {
  const url = typeof picture === 'string' ? picture : URL.createObjectURL(picture);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const drawn = canvas.getContext('2d', { willReadFrequently: true });
    if (!drawn) throw new Error('no canvas');
    drawn.drawImage(img, 0, 0);
    return drawn.getImageData(0, 0, canvas.width, canvas.height);
  } finally {
    if (typeof picture !== 'string') URL.revokeObjectURL(url);
  }
}

/** Draws the clear picture with its marks blurred: what the member sees and, on the phone, what is sent. */
export function drawBlurred(canvas: HTMLCanvasElement, clear: ImageData, marks: readonly BlurRect[]): void {
  const pixels = new ImageData(new Uint8ClampedArray(clear.data), clear.width, clear.height);
  blurPixels(pixels.data, clear, marks);
  canvas.width = clear.width;
  canvas.height = clear.height;
  canvas.getContext('2d')?.putImageData(pixels, 0, 0);
}
