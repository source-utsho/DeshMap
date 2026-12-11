// The three panes of the map route (docs/DESIGN.md "The three panes"): stories ← map → camera.
// Pure rules, unit-tested (panes.test.ts): which pane an address names, the address of a pane, the
// pane beside another, whether a gesture is a sideways swipe, and where a released swipe settles.
// Isomorphic; the map route's first load does not import it (Panes.tsx, loaded on demand, does).

export const PANES = ['stories', 'map', 'camera'] as const;
export type Pane = (typeof PANES)[number];

/** The pane an address names (`?pane=stories`); anything else is the map. */
export function paneOf(search: string | URLSearchParams): Pane {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const value = params.get('pane');
  return value === 'stories' || value === 'camera' ? value : 'map';
}

/**
 * The address of `pane` over the map address `href` (path and query): the map's own choices (place,
 * filters, metric, work) stay, `pane` is set or, for the map, removed. The hash is dropped.
 */
export function paneHref(href: string, pane: Pane): string {
  const hash = href.indexOf('#');
  const bare = hash < 0 ? href : href.slice(0, hash);
  const q = bare.indexOf('?');
  const path = q < 0 ? bare : bare.slice(0, q);
  const params = new URLSearchParams(q < 0 ? '' : bare.slice(q + 1));
  params.delete('pane');
  if (pane !== 'map') params.set('pane', pane);
  const query = params.toString();
  return query ? `${path || '/'}?${query}` : path || '/';
}

/** -1 = the pane to the left, +1 = the pane to the right; null at either end. */
export function besidePane(pane: Pane, step: -1 | 1): Pane | null {
  const next = PANES.indexOf(pane) + step;
  return next < 0 || next >= PANES.length ? null : PANES[next];
}

/** Where a pane stands across the screen: stories -1, map 0, camera 1 (in screen widths). */
export function paneIndex(pane: Pane): number {
  return PANES.indexOf(pane) - 1;
}

/** Where the stories pane's left edge rests while `pane` shows (px): 0, -width, -2 × width. */
export function paneRest(pane: Pane, width: number): number {
  return (paneIndex(pane) + 1) * -width || 0;
}

/** Pixels a finger must travel before a gesture is read as one direction or the other. */
export const SWIPE_SLOP = 10;

/**
 * Whether a gesture so far is a sideways swipe ('x'), a vertical drag ('y'), or not yet either.
 * Sideways only when clearly more across than down (1.2 : 1): a sheet dragged up a little aslant
 * stays a sheet drag.
 */
export function swipeAxis(dx: number, dy: number, slop = SWIPE_SLOP): 'x' | 'y' | null {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < slop && ay < slop) return null;
  return ax > ay * 1.2 ? 'x' : 'y';
}

/**
 * The pane a released swipe settles on. `dx` is how far the finger moved (positive = to the right,
 * which brings in the pane on the left), `velocity` in px/s. A quarter of the screen, or a flick of
 * 400 px/s the same way, moves one pane; never past the end, never two at once.
 */
export function settlePane(from: Pane, dx: number, width: number, velocity: number): Pane {
  const far = Math.abs(dx) > width * 0.25;
  const flick = Math.abs(velocity) > 400 && Math.sign(velocity) === Math.sign(dx);
  if (!far && !flick) return from;
  return besidePane(from, dx > 0 ? -1 : 1) ?? from;
}

/**
 * How far across the screen the side panes are drawn while a finger moves (in px, the stories
 * pane's left edge relative to the screen's): at rest on the map -width, on stories 0. Past the
 * ends the movement follows at a third, so an end feels like an end.
 */
export function dragOffset(from: Pane, dx: number, width: number): number {
  const rest = paneRest(from, width);
  const raw = rest + dx;
  const min = -2 * width;
  const max = 0;
  if (raw > max) return max + (raw - max) / 3;
  if (raw < min) return min + (raw - min) / 3;
  return raw;
}
