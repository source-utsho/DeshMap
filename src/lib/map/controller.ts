// The one way the rest of the app talks to the map. The map itself (MapLibre) is loaded after first
// paint as a separate chunk; this file has only types, so importing it costs nothing.

import type { Map as MapLibreMap } from 'maplibre-gl';
import type { Lang, PlaceTier, Stage, WorkType } from '../i18n';
import type { Theme } from '../theme';
import type { BBox, LngLat } from './config';

/** Where to move the camera for a place: its bounding box if it has an outline, else its centre. */
export interface PlaceTarget {
  placeId?: string;
  bbox?: BBox | null;
  centre?: LngLat | null;
  /** Used with `centre` when there is no bbox. Default 11. */
  zoom?: number;
}

/** What the visitor chose to see (docs/SPEC.md §1 "Filters"). Mirrors the URL. */
export interface MapFilters {
  stages?: Stage[];
  workTypes?: WorkType[];
  /** "2026-27" */
  fiscalYear?: string;
  minTaka?: number;
  maxTaka?: number;
  /** What the place shading counts. */
  metric?: 'works' | 'taka' | 'taka_per_person';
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
  tier?: PlaceTier;
  lngLat: LngLat;
}

export interface WorkClick {
  /** The work's anchor record id (`/w/<recordId>`). */
  recordId: string;
  lngLat: LngLat;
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
}

export interface MapController {
  /** Eases the camera to a place, keeping it clear of the sheet. Jumps under reduced motion. */
  flyToPlace(target: PlaceTarget): void;
  /** Eases to a point (used by "near me"; the coordinates never leave the device). */
  flyTo(centre: LngLat, zoom?: number): void;
  /** Back to the whole country. */
  resetView(): void;

  /** Highlights a place (2px accent outline + soft fill). Stub until the data layers exist. */
  setSelectedPlace(placeId: string | null): void;
  /** Applies the visitor's filters to the data layers. Stub until the data layers exist. */
  setFilters(filters: MapFilters): void;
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
