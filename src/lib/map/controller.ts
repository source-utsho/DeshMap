// The one way the rest of the app talks to the map. The map itself (MapLibre) is loaded after first
// paint as a separate chunk; this file has only types, so importing it costs nothing.

import type { Map as MapLibreMap } from 'maplibre-gl';
import type { AnyPlaceTier, Lang } from '../i18n';
import type { Theme } from '../theme';
import type { BBox, LngLat } from './config';
import type { SelectedChip } from './home-view';
import type { MapFilters } from './metric';

export type { MapFilters };

/** Where to move the camera for a place: its bounding box if it has an outline, else its centre. */
export interface PlaceTarget {
  placeId?: string;
  /** The place's tier: an upazila is framed inside its own zoom tier (frameMaxZoom). */
  tier?: AnyPlaceTier | null;
  bbox?: BBox | null;
  centre?: LngLat | null;
  /** Used with `centre` when there is no bbox. Default 11. */
  zoom?: number;
  /** Jump instead of easing (the first view of a shared link). */
  instant?: boolean;
}

/** Space covered by the sheet, the panel and the floating controls, in CSS pixels. */
export interface MapPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface PlaceClick {
  placeId: string;
  tier?: AnyPlaceTier;
  /** The place's name in the map's language, from the tile (for an instant header). */
  name?: string;
  bbox?: BBox | null;
  lngLat: LngLat;
}

export interface WorkClick {
  /** The work's anchor record id (`/w/<recordId>`). */
  recordId: string;
  lngLat: LngLat;
  /** An "about here" marker was tapped, not a pin or a road. */
  about?: boolean;
}

export interface MapMove {
  centre: LngLat;
  zoom: number;
  bounds: BBox;
}

export interface MapEvents extends Record<string, unknown> {
  placeClick: PlaceClick;
  workClick: WorkClick;
  moveEnd: MapMove;
  /** The zoom changed (also during a move); for the legend, which follows the tier shown. */
  zoom: number;
}

/** The visitor's position, drawn as a dot on their own screen only (never sent anywhere). */
export interface Here {
  lngLat: LngLat;
  /** Metres. */
  accuracy: number;
}

export interface MapController {
  /** Eases the camera to a place, keeping it clear of the sheet. Jumps under reduced motion. */
  flyToPlace(target: PlaceTarget): void;
  /** Eases to a point (used by "near me"; the coordinates never leave the device). */
  flyTo(centre: LngLat, zoom?: number): void;
  /** Back to the whole country. */
  resetView(): void;

  /** Highlights a place (2px accent outline + soft fill); null clears. */
  setSelectedPlace(placeId: string | null): void;
  /** Rings a work's pin or road (its anchor record id); null clears. */
  setSelectedWork(recordId: string | null): void;
  /**
   * Whether "about here" markers may show (HomeView.about, the server's answer): their layers and
   * taps exist only while they may. Off until told otherwise.
   */
  setAbout(on: boolean): void;
  /** The selected place's chip, drawn at every zoom with the sheet's numbers; null clears. */
  setSelectedChip(chip: SelectedChip | null): void;
  /** Applies the visitor's filters and metric to the data layers, without rebuilding the map. */
  setFilters(filters: MapFilters): void;
  /** The data version of the page (`pub` rebuilt or updated): tile addresses change with it. */
  setDataVersion(version: string): void;
  /** The visitor's position dot; null hides it. */
  setHere(here: Here | null): void;
  getSelectedPlace(): string | null;
  getFilters(): MapFilters;

  /** Tells the camera what part of the canvas is covered; eased, so the map slides with the sheet. */
  setPadding(padding: Partial<MapPadding>): void;
  setTheme(theme: Theme): void;
  setLang(lang: Lang): void;

  on<K extends keyof MapEvents>(event: K, handler: (payload: MapEvents[K]) => void): () => void;

  /**
   * Runs `setup` now and again after every restyle (a theme or language change replaces the style,
   * which removes added sources and layers). This is where data layers are added.
   */
  onStyle(setup: (map: MapLibreMap) => void): () => void;

  /** The MapLibre map, for the data-layer code. Everything else should use the methods above. */
  getMap(): MapLibreMap;
  destroy(): void;
}
