// DeshMap's own layers on the map: place fills, P1 pins, P2 road lines (docs/SPEC.md §1,
// docs/DESIGN.md "The map"). NOT BUILT YET — the functions below are the agreed shape, called by
// the map engine at the right moments, and currently do nothing.
//
// For the session that builds them:
//   • Add sources and layers in `addDataLayers`. It runs as soon as the basemap style is ready
//     (MapLibre's `style.load`, before the basemap tiles have arrived) and again after every
//     theme/language change (a restyle drops added layers); `applyDataState` follows each run.
//     Make it safe to run twice on the same style (check `map.getSource` first): a restored WebGL
//     context also fires `style.load`. See src/lib/map/style-setups.ts.
//   • Insert area fills before ANCHOR_AREAS (under roads and labels) and pins/lines before
//     ANCHOR_MARKS (over roads, under labels), both from './style'.
//   • Colours come from `stageHex(stage, theme)` in '@/lib/design/tokens': MapLibre cannot read CSS variables.
//   • Location honesty (CLAUDE.md): only precision 1 becomes a pin and only precision 2 a line.
//     Everything else shades a place. Never a pin on a centroid.
//   • Emit `placeClick` / `workClick` through the `emit` function given to `addDataLayers`.

import type { Map as MapLibreMap } from 'maplibre-gl';
import type { Theme } from '../theme';
import type { MapEvents, MapFilters } from './controller';

export interface DataLayerState {
  theme: Theme;
  selectedPlaceId: string | null;
  filters: MapFilters;
}

export type EmitMapEvent = <K extends keyof MapEvents>(event: K, payload: MapEvents[K]) => void;

/** Adds DeshMap's sources and layers to a freshly loaded style. Stub. */
export function addDataLayers(map: MapLibreMap, state: DataLayerState, emit: EmitMapEvent): void {
  void map;
  void state;
  void emit;
}

/** Updates the selection outline and the layer filters after a change. Stub. */
export function applyDataState(map: MapLibreMap, state: DataLayerState): void {
  void map;
  void state;
}
