// The map's keyboard (MapLibre's keyboard handler): the arrow keys pan the map, with Shift they
// turn or tilt it, and + / − zoom. A pan by keyboard is the visitor taking the map, as a drag is:
// following lets go (X1 check minor: keyboard panning did not stop following). A keyboard zoom
// keeps following, as the wheel does.

const PAN_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
// (MapLibre reads keyCode: 37-40 are the arrows)
const PAN_CODES = new Set([37, 38, 39, 40]);

/** Whether the camera move this event started is the visitor panning with the arrow keys. */
export function isKeyboardPan(event: Event | undefined | null): boolean {
  if (!event || event.type !== 'keydown') return false;
  const e = event as KeyboardEvent;
  if (e.shiftKey) return false;
  return PAN_KEYS.has(e.key) || PAN_CODES.has(e.keyCode);
}
