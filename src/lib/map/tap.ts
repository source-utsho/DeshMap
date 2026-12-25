// What a tap on the map chooses (review round 2, 9 Dec 2026). A finger is not a cursor, so a work
// (a pin or a road) within a few pixels of the tap counts. A place is different: its shading is
// under the finger, and a chip that is only near the finger belongs to a place that is not. Giving
// any chip within 10 px priority over the fill chose a neighbour on 21% of taps (phone, Gazipur
// selected), and the selected place's own chip, drawn on top, turned taps into nothing.

/** Something drawn near the tap, with its distance from the tap in screen pixels. */
export interface TapHit {
  layer: string;
  /** The place's id (fills, chips) or the work's record id (pins, roads). */
  id: string;
  distance: number;
}

export interface TapLayers {
  pins: string;
  roads: string;
  /** "About here" markers (docs/specs/about-here). */
  about: string;
  /** Every chip layer, the selected place's one included. */
  chips: readonly string[];
  /** The selected place's chip: it carries the sheet's number and never takes a tap. */
  chipSelected: string;
}

export type TapChoice = { kind: 'work'; hit: TapHit } | { kind: 'place'; hit: TapHit } | null;

const nearest = (hits: TapHit[]) => hits.reduce<TapHit | undefined>((best, h) => (!best || h.distance < best.distance ? h : best), undefined);

/**
 * `near`: pins, roads, "about here" markers and chips within the slack box around the tap; `fills`: the place shading
 * exactly under the tap (fill or "no data"), topmost first.
 * 1. the nearest pin, else the nearest road, within the slack;
 * 2. a chip exactly under the finger (distance 0: its box holds the point), the nearest one;
 * 3. the nearest "about here" marker within the slack: after all that is drawn over it (a marker says
 *    less, and lies under pins, roads and chips), before the place it lies on (AH6b);
 * 4. the place under the finger;
 * 5. only where no place is under the finger (the sea, the border), the nearest chip.
 * The selected place's chip takes no part: it is the place already chosen, and drawn on top it hid
 * the chip and the shading beneath it.
 */
export function chooseTap(near: TapHit[], fills: TapHit[], layers: TapLayers): TapChoice {
  const nearestOf = (layer: string) => nearest(near.filter((h) => h.layer === layer));
  const work = nearestOf(layers.pins) ?? nearestOf(layers.roads);
  if (work) return { kind: 'work', hit: work };
  const chips = near.filter((h) => h.layer !== layers.chipSelected && layers.chips.includes(h.layer));
  const exact = nearest(chips.filter((h) => h.distance === 0));
  if (exact) return { kind: 'place', hit: exact };
  const marker = nearestOf(layers.about);
  if (marker) return { kind: 'work', hit: marker };
  if (fills[0]) return { kind: 'place', hit: fills[0] };
  const chip = nearest(chips);
  return chip ? { kind: 'place', hit: chip } : null;
}
