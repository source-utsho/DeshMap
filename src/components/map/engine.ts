// The map itself. This module (and MapLibre with it) is loaded with a dynamic import after the page
// has painted, so none of it counts against the first-load budget (docs/DESIGN.md "Performance").

import { Map as MapLibreMap, setWorkerUrl, type LngLatBoundsLike, type PaddingOptions } from 'maplibre-gl';
import type { Lang } from '@/lib/i18n';
import {
  BANGLADESH_BBOX,
  CAMERA_BBOX,
  CAMERA_MS,
  MAX_ZOOM,
  MIN_ZOOM,
  type BBox,
  type LngLat,
} from '@/lib/map/config';
import type { Here, MapController, MapEvents, MapFilters, MapPadding, PlaceTarget } from '@/lib/map/controller';
import { addDataLayers, applyDataState, type DataLayerState } from '@/lib/map/data-layers';
import { Emitter } from '@/lib/map/emitter';
import type { GeoFeature } from '@/lib/map/geojson';
import type { SelectedChip } from '@/lib/map/home-view';
import { buildBasemapStyle, type MapFonts } from '@/lib/map/style';
import { StyleSetups } from '@/lib/map/style-setups';
import { frameMaxZoom } from '@/lib/map/tiers';
import type { Theme } from '@/lib/theme';

// The bundler copies MapLibre's worker next to the app's other static files and gives its address,
// so the worker is same-origin (CSP worker-src 'self') and always the version of the library in use.
const WORKER_URL = new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href;

interface BaseEngineOptions {
  container: HTMLElement;
  lang: Lang;
  theme: Theme;
  /** Tile URL template of the basemap. */
  tiles: string;
  fonts: MapFonts;
  padding: MapPadding;
  /** Accessible name of the map canvas. */
  label: string;
}

/**
 * A map either carries DeshMap's data layers (the map route) or shows only the basemap and the
 * layers its page adds itself (`dataLayers: false`: the contribution pin picker, where other works'
 * pins and the place shading would be mistaken for the work being pinned).
 */
export type EngineOptions = BaseEngineOptions & (DataLayerOptions | { dataLayers: false });

interface DataLayerOptions {
  dataLayers?: true;
  /** The data version of `pub` the page was rendered from (part of the tile addresses). */
  dataVersion: string;
  /** What the page shows when the map starts, so the first tiles are already the right ones. */
  filters?: MapFilters;
  selectedPlaceId?: string | null;
  selectedWork?: string | null;
  selectedChip?: SelectedChip | null;
}

const toBounds = ([w, s, e, n]: BBox): LngLatBoundsLike => [
  [w, s],
  [e, n],
];

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/** The legend and the layers button along the bottom of the map (src/components/shell/HomeShell.tsx). */
const LEGEND_ROOM = 56;

function reducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Camera moves are eased and short; with reduced motion they are jumps (docs/DESIGN.md "The map"). */
function moveOptions() {
  return { duration: reducedMotion() ? 0 : CAMERA_MS, easing: easeOutCubic, linear: true } as const;
}

/**
 * Labels are drawn with the page's own fonts (see src/lib/map/style.ts). A font that has not
 * finished loading would be drawn — and cached — in a fallback face, so wait for both first, but
 * not for ever: a map with fallback letters is better than no map.
 */
async function fontsReady(fonts: MapFonts): Promise<void> {
  if (!document.fonts?.load) return;
  const wanted = [
    document.fonts.load(`400 16px "${fonts.bn}"`, 'বাংলাদেশ'),
    document.fonts.load(`600 16px "${fonts.bn}"`, 'বাংলাদেশ'),
    document.fonts.load(`400 16px "${fonts.latin}"`, 'Bangladesh'),
    document.fonts.load(`600 16px "${fonts.latin}"`, 'Bangladesh'),
  ];
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, 6000));
  await Promise.race([Promise.allSettled(wanted).then(() => undefined), timeout]);
}

class Controller implements MapController {
  private readonly emitter = new Emitter<MapEvents>();
  private readonly setups: StyleSetups<MapLibreMap>;
  private padding: MapPadding;
  private selectedPlaceId: string | null = null;
  private selectedOutline: GeoFeature | null = null;
  private selectedWork: string | null = null;
  private selectedChip: SelectedChip | null = null;
  private about = false;
  /** The "about here" marker tapped last: on a phone its story opens and no work is selected here. */
  private tappedAbout: string | null = null;
  private filters: MapFilters = {};
  private version: string;
  private here: Here | null = null;
  private readonly outlines = new Map<string, Promise<GeoFeature | null>>();
  /** A place the camera is on its way to, until when: a change of padding meanwhile re-aims at it. */
  private fitting: { bbox: BBox; maxZoom: number; until: number } | null = null;
  private destroyed = false;

  constructor(
    private readonly map: MapLibreMap,
    private readonly options: EngineOptions,
  ) {
    this.padding = { ...options.padding };
    const data = options.dataLayers === false ? null : options;
    this.version = data?.dataVersion ?? '';
    this.filters = { ...data?.filters };
    this.selectedWork = data?.selectedWork ?? null;
    this.selectedChip = data?.selectedChip ?? null;
    this.setups = new StyleSetups(map, () => applyDataState(map, this.dataState()));
    if (data?.selectedPlaceId) this.setSelectedPlace(data.selectedPlaceId);
    map.on('moveend', () => {
      const c = map.getCenter();
      const b = map.getBounds();
      this.emitter.emit('moveEnd', {
        centre: [c.lng, c.lat],
        zoom: map.getZoom(),
        bounds: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()],
      });
    });
    // `style.load` fires once the first style is ready (before its tiles have arrived), and again
    // whenever a restyle has replaced it — by diff inside setStyle itself, or later after a rebuild.
    map.on('style.load', () => {
      if (!this.destroyed) this.setups.styleLoaded();
    });
    if (data) this.setups.add((m) => addDataLayers(m, this.dataState(), (event, payload) => this.emitter.emit(event, payload)));
    this.on('workClick', (click) => this.setTappedAbout(click.about ? click.recordId : null));
    this.on('placeClick', () => this.setTappedAbout(null));
  }

  private dataState(): DataLayerState {
    return {
      theme: this.options.theme,
      lang: this.options.lang,
      fonts: this.options.fonts,
      selectedPlaceId: this.selectedPlaceId,
      selectedOutline: this.selectedOutline,
      selectedWork: this.selectedWork,
      selectedChip: this.selectedChip,
      about: this.about,
      aboutWork: this.tappedAbout ?? this.selectedWork,
      filters: this.filters,
      version: this.version,
      here: this.here,
    };
  }

  /** The outline of a place for the selection line, fetched once per place. */
  private outline(placeId: string): Promise<GeoFeature | null> {
    let found = this.outlines.get(placeId);
    if (!found) {
      found = fetch(`/api/tiles/outline/${encodeURIComponent(placeId)}`, { credentials: 'same-origin' })
        .then((r) => (r.ok ? (r.json() as Promise<GeoFeature>) : null))
        .then((f) => (f && f.geometry ? f : null))
        .catch(() => null);
      this.outlines.set(placeId, found);
      // A failed fetch (offline) is tried again next time.
      void found.then((f) => f === null && this.outlines.delete(placeId));
    }
    return found;
  }

  /** Applies selection and filters now if the data layers exist; otherwise they get them when added. */
  private applyState(): void {
    if (this.setups.isReady) applyDataState(this.map, this.dataState());
  }

  private restyle(): void {
    if (this.destroyed) return;
    const { theme, lang, tiles, fonts } = this.options;
    // A restyle drops every source and layer that is not in the basemap style; the `style.load`
    // that follows puts ours back.
    const before = this.map.style;
    this.setups.styleChanging();
    this.map.setStyle(buildBasemapStyle({ theme, lang, tiles, fonts }), { diff: true });
    // A diff that changed nothing (or was refused) fires no `style.load`: the old style, with our
    // layers still in it, stays — so it is ready again as it is.
    if (!this.setups.isReady && this.map.style === before) this.setups.resume();
  }

  /** Frames a box: a union fills the screen at about zoom 12, closer than that it would be cropped. */
  private fit(bbox: BBox, options: ReturnType<typeof moveOptions> | { duration: number }, maxZoom = frameMaxZoom(null)) {
    // The legend and the layers button sit along the bottom of the map: keep the place above them.
    this.map.fitBounds(toBounds(bbox), { ...options, padding: { top: 16, right: 24, bottom: 24 + LEGEND_ROOM, left: 24 }, maxZoom });
  }

  flyToPlace(target: PlaceTarget): void {
    const options = target.instant ? { ...moveOptions(), duration: 0 } : moveOptions();
    if (target.bbox) {
      const maxZoom = frameMaxZoom(target.tier);
      this.fitting = { bbox: target.bbox, maxZoom, until: performance.now() + options.duration + 150 };
      this.fit(target.bbox, options, maxZoom);
    } else if (target.centre) {
      this.map.easeTo({ ...options, center: target.centre, zoom: target.zoom ?? 11 });
    }
  }

  flyTo(centre: LngLat, zoom?: number): void {
    this.map.easeTo({ ...moveOptions(), center: centre, zoom: zoom ?? Math.max(this.map.getZoom(), 11) });
  }

  resetView(): void {
    this.map.fitBounds(toBounds(BANGLADESH_BBOX), { ...moveOptions(), padding: 12 });
  }

  setSelectedPlace(placeId: string | null): void {
    const id = placeId === 'BD' ? null : placeId;
    if (id === this.selectedPlaceId) return;
    this.selectedPlaceId = id;
    // Another place, or none: the marker tapped before is no longer what is looked at.
    this.tappedAbout = null;
    // Until the outline arrives, no line at all is better than the previous place's.
    this.selectedOutline = null;
    this.applyState();
    if (!id) return;
    void this.outline(id).then((feature) => {
      if (this.destroyed || this.selectedPlaceId !== id) return;
      this.selectedOutline = feature;
      this.applyState();
    });
  }

  setSelectedWork(recordId: string | null): void {
    if (recordId === this.selectedWork) return;
    this.selectedWork = recordId;
    this.tappedAbout = null;
    this.applyState();
  }

  private setTappedAbout(recordId: string | null): void {
    if (recordId === this.tappedAbout) return;
    this.tappedAbout = recordId;
    this.applyState();
  }

  setAbout(on: boolean): void {
    if (on === this.about) return;
    this.about = on;
    this.applyState();
  }

  setSelectedChip(chip: SelectedChip | null): void {
    if (JSON.stringify(chip) === JSON.stringify(this.selectedChip)) return;
    this.selectedChip = chip;
    this.applyState();
  }

  setFilters(filters: MapFilters): void {
    this.filters = { ...filters };
    this.applyState();
  }

  setDataVersion(version: string): void {
    if (version === this.version) return;
    this.version = version;
    this.applyState();
  }

  setHere(here: Here | null): void {
    this.here = here;
    this.applyState();
  }

  getSelectedPlace(): string | null {
    return this.selectedPlaceId;
  }

  getFilters(): MapFilters {
    return { ...this.filters };
  }

  setPadding(padding: Partial<MapPadding>): void {
    const next = { ...this.padding, ...padding };
    const same = (Object.keys(next) as (keyof MapPadding)[]).every((k) => next[k] === this.padding[k]);
    if (same) return;
    this.padding = next;
    // The sheet rose while the camera was on its way to a place: a padding ease would stop that
    // flight half-way, so the flight is aimed again with the new padding instead.
    if (this.fitting && performance.now() < this.fitting.until) {
      this.map.setPadding(next as PaddingOptions);
      this.fit(this.fitting.bbox, moveOptions(), this.fitting.maxZoom);
      this.fitting.until = performance.now() + CAMERA_MS + 150;
      return;
    }
    this.map.easeTo({ padding: next as PaddingOptions, duration: reducedMotion() ? 0 : 300, easing: easeOutCubic });
  }

  setTheme(theme: Theme): void {
    if (theme === this.options.theme) return;
    this.options.theme = theme;
    this.restyle();
  }

  setLang(lang: Lang): void {
    if (lang === this.options.lang) return;
    this.options.lang = lang;
    this.restyle();
  }

  on<K extends keyof MapEvents>(event: K, handler: (payload: MapEvents[K]) => void): () => void {
    return this.emitter.on(event, handler);
  }

  onStyle(setup: (map: MapLibreMap) => void): () => void {
    return this.setups.add(setup);
  }

  getMap(): MapLibreMap {
    return this.map;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.emitter.clear();
    this.setups.clear();
    this.map.remove();
  }
}

/** Creates the map and resolves when its first style and tiles are on screen. */
export async function createMapController(options: EngineOptions): Promise<MapController> {
  setWorkerUrl(WORKER_URL);
  await fontsReady(options.fonts);

  const { container, theme, lang, tiles, fonts, padding, label } = options;
  const map = new MapLibreMap({
    container,
    style: buildBasemapStyle({ theme, lang, tiles, fonts }),
    bounds: toBounds(BANGLADESH_BBOX),
    fitBoundsOptions: { padding: { top: padding.top + 12, right: padding.right + 12, bottom: padding.bottom + 12, left: padding.left + 12 } },
    maxBounds: toBounds(CAMERA_BBOX),
    minZoom: MIN_ZOOM,
    maxZoom: MAX_ZOOM,
    // Attribution is drawn by the page (MapAttribution), quietly and in the right place for the sheet.
    attributionControl: false,
    // A flat, north-up map: nobody should get lost by turning or tilting it by accident.
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    renderWorldCopies: false,
    fadeDuration: reducedMotion() ? 0 : 200,
    locale: { 'Map.Title': label },
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  // The camera keeps the country centred in what the sheet leaves visible.
  map.setPadding(padding as PaddingOptions);

  const controller = new Controller(map, { ...options });

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    map.once('load', () => {
      settled = true;
      resolve();
    });
    map.on('error', (event) => {
      // Before the first load an error means there is no map to show; afterwards it is a tile or
      // two missing, which the map survives.
      if (!settled) {
        settled = true;
        reject(event.error);
      } else {
        console.warn('[map]', event.error?.message ?? event);
      }
    });
  }).catch((error) => {
    controller.destroy();
    throw error;
  });

  return controller;
}
