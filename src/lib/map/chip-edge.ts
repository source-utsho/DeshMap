// Which count chips to hide because the edge of the map, or a control drawn over it, cuts them
// (review round 4, 10 Dec 2026). MapLibre places a chip whenever its anchor is inside the tiles, and
// the canvas edge then cuts it; Bangla and English both read left to right, so a chip cut at the
// left edge loses its leading digits and "৬১টি কাজ" reads "১টি কাজ", a believable wrong count.
// The same for the search pill, the legend, the layers button and the sheet. A chip that does not
// fit whole is hidden (opacity 0 through feature-state); the shading still tells.

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface ChipBox {
  id: string | number;
  /** The chip's anchor on the canvas, px. */
  x: number;
  y: number;
  /** The whole chip (words and pill), px. */
  width: number;
  height: number;
  /**
   * How far the chip may sit above or below its anchor: a chip of `dm-chips-local` takes the
   * first of centre, top and bottom that has room, and which one is not reported back.
   */
  shift: number;
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/**
 * The chips that do not stand whole inside the view and clear of the controls over it. Sideways a
 * chip is centred on its anchor; up and down it may be anywhere within `shift`, so it is kept only
 * when every place it may be is clear (a chip hidden too often costs a number; one cut costs truth).
 */
export function cutChips(
  chips: readonly ChipBox[],
  view: { width: number; height: number },
  overlays: readonly Rect[],
  /** Px of the pill's own padding beside the words that may be cut without cutting a letter. */
  sidePadding = 6,
): Set<string | number> {
  const out = new Set<string | number>();
  for (const c of chips) {
    const box: Rect = {
      left: c.x - c.width / 2 + sidePadding,
      right: c.x + c.width / 2 - sidePadding,
      top: c.y - c.height / 2 - c.shift,
      bottom: c.y + c.height / 2 + c.shift,
    };
    const outside = box.left < 0 || box.top < 0 || box.right > view.width || box.bottom > view.height;
    if (outside || overlays.some((o) => overlaps(box, o))) out.add(c.id);
  }
  return out;
}

/**
 * Runs `fn` at most once every `ms`, and once more after the last call (review round 5: hiding
 * cut chips only at rest left them cut for the ~3 s a slow phone takes to load every tile, and
 * after each pan). Called on every frame the map draws, it checks a few times a second while
 * tiles arrive and chips fade in, and stops when the map stops drawing.
 */
export function atMostEvery(ms: number, fn: () => void): () => void {
  let last = -Infinity;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const run = () => {
    timer = null;
    last = Date.now();
    fn();
  };
  return () => {
    if (timer) return;
    const wait = last + ms - Date.now();
    if (wait <= 0) run();
    else timer = setTimeout(run, wait);
  };
}
