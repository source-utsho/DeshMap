// DeshMap's own layers on the map (docs/SPEC.md §1, docs/DESIGN.md "The map"):
//   • places of the zoom's tier, shaded by the chosen metric (5-step ramp, "no data" hatched),
//     hairline boundaries, and a count chip at each place's label point (P3–P5 get no marker);
//   • the selected place: 2 px accent outline over a soft accent fill;
//   • P1 pins (28 px, stage colour, work-type glyph) and P2 road lines (stage colour on a casing);
//   • "about here" markers, only while the server says they may show: an 18 px dashed ring, and a
//     1 km disc round the chosen one (docs/specs/about-here/SPEC.md §4);
//   • the visitor's own position, when "near me" found it (drawn only on their screen).
// Location honesty (CLAUDE.md): only precision 1 is a pin and only precision 2 a line — the tile
// server never sends anything else as a pin or a line. An "about here" marker is neither: it has its
// own tile layer and its own look.
//
// `addDataLayers` runs as soon as a style is ready and again after every restyle (theme, language),
// so it is safe to run twice on one style. `applyDataState` follows each run and every change of
// selection, filters or data version; it only touches what changed (a new tile address reloads tiles).

import type {
  ExpressionSpecification,
  FilterSpecification,
  GeoJSONSource,
  LayerSpecification,
  Map as MapLibreMap,
  MapGeoJSONFeature,
  MapMouseEvent,
  SymbolLayerSpecification,
  VectorTileSource,
} from 'maplibre-gl';
import { TOKENS, stageHex } from '../design/tokens';
import { STAGE_KEYS, isPlaceTier, type Lang } from '../i18n';
import type { Theme } from '../theme';
import { ABOUT_MIN_ZOOM } from '../loc/about';
import { aboutDisc, addNewPoints, type MarkPoint } from './about-disc';
import { rampColors } from './choropleth';
import { BASEMAP_BBOX, type LngLat } from './config';
import type { Here, MapEvents } from './controller';
import type { GeoData, GeoFeature, GeoFeatureCollection } from './geojson';
import type { SelectedChip } from './home-view';
import { filterQuery } from './home-link';
import { imageId, paintImage, parseImageId, PIN_SIZE, RING_SIZE } from './images';
import { DEFAULT_METRIC, type MapFilters, type Metric } from './metric';
import { ANCHOR_AREAS, ANCHOR_MARKS, fontStack, type MapFonts } from './style';
import { ABOUT_PROPS, decodeBBox, labelProp, PLACE_PROPS, rampProp, SOURCE_LAYER, WORK_PROPS } from './tile-schema';
import { chooseTap, type TapHit } from './tap';
import { atMostEvery, cutChips, type ChipBox, type Rect } from './chip-edge';
import { OVERLAYS_CHANGED } from './overlay-event';
import { PLACES_MAX_ZOOM, PLACES_MIN_ZOOM, WORKS_MAX_ZOOM, WORKS_MIN_ZOOM } from './tiers';

export interface DataLayerState {
  theme: Theme;
  lang: Lang;
  fonts: MapFonts;
  selectedPlaceId: string | null;
  /** The selected place's outline (GeoJSON), once fetched. */
  selectedOutline: GeoFeature | null;
  /** Anchor record id of the work whose preview is open. */
  selectedWork: string | null;
  /** The selected place's chip with the sheet's numbers, drawn at every zoom. */
  selectedChip: SelectedChip | null;
  /** "About here" markers may show (HomeView.about). */
  about: boolean;
  /** Record id of the work whose markers get their disc: the one tapped, or whose preview is open. */
  aboutWork: string | null;
  filters: MapFilters;
  /** Data version: part of the tile addresses. */
  version: string;
  here: Here | null;
}

export type EmitMapEvent = <K extends keyof MapEvents>(event: K, payload: MapEvents[K]) => void;


/** Road works' line: dashes of two line widths, one width apart (the legend draws the same). */
export const ROAD_DASH: [number, number] = [2, 1];
export const SOURCES = { places: 'dm-places', works: 'dm-works', selected: 'dm-selected', selectedChip: 'dm-selected-chip', aboutDisc: 'dm-about-disc', here: 'dm-here' } as const;

/** The bases (tiles' `bs`) whose pin has a dotted ring: not typed in the record, matched (an institution, a compound) or chosen. */
export const DOTTED_BASES: readonly string[] = ['matched', 'compound', 'agent'];

/**
 * Road lines' widths (px) at zoom 10, 13 and 16, the casing and the stage-coloured dashes. A road
 * found by its name in the title (basis `named`, method 9) is drawn thinner than one the record gives
 * or cites, in the same colours and dashes (which scale with the width, so its dashes are finer):
 * the title only names it (docs/DESIGN.md "Road lines").
 */
export const ROAD_WIDTHS = {
  line: [3, 4, 6],
  casing: [6, 8, 11],
  namedLine: [2, 2.5, 3.5],
  namedCasing: [4, 5, 7],
} as const;

/** A road width by zoom, the named road's where the feature's basis is `named`. */
export function roadWidth(part: 'line' | 'casing'): ExpressionSpecification {
  const named = part === 'line' ? ROAD_WIDTHS.namedLine : ROAD_WIDTHS.namedCasing;
  const full = ROAD_WIDTHS[part];
  const at = (i: number) => ['case', ['==', ['get', WORK_PROPS.basis], 'named'], named[i], full[i]];
  return ['interpolate', ['linear'], ['zoom'], 10, at(0), 13, at(1), 16, at(2)] as unknown as ExpressionSpecification;
}

export const LAYERS = {
  fill: 'dm-place-fill',
  noData: 'dm-place-nodata',
  lineCasing: 'dm-place-line-casing',
  line: 'dm-place-line',
  selectedFill: 'dm-selected-fill',
  selectedCasing: 'dm-selected-casing',
  selectedLine: 'dm-selected-line',
  roadsCasing: 'dm-roads-casing',
  roadsSelected: 'dm-roads-selected',
  roads: 'dm-roads-line',
  aboutDisc: 'dm-about-disc-fill',
  aboutDiscEdge: 'dm-about-disc-edge',
  about: 'dm-about',
  /** The ring's room among the labels: never seen, above every base-map name (aboutRingLayers). */
  aboutRoom: 'dm-about-room',
  pinsSelected: 'dm-pins-selected',
  pins: 'dm-pins',
  hereHalo: 'dm-here-halo',
  here: 'dm-here',
  chips: 'dm-chips',
  /** Divisions, upazilas, city corporations, unions, pourashavas: each many chips tall where it is drawn. */
  chipsLocal: 'dm-chips-local',
  chipSelected: 'dm-chip-selected',
} as const;

/** Every layer that draws a place's chip (a tap on one chooses that place). */
export const CHIP_LAYERS = [LAYERS.chipSelected, LAYERS.chips, LAYERS.chipsLocal] as const;

/** How far from a marker's centre a tap counts, in px: a 44 px target, though the ring is 18. */
const ABOUT_TAP = 22;

const EMPTY: GeoFeatureCollection = { type: 'FeatureCollection', features: [] };

/** Tile addresses carry the filters, the data version and (for places) the language. */
export function tileUrls(state: Pick<DataLayerState, 'filters' | 'version' | 'lang'>): { places: string; works: string } {
  const query = filterQuery(state.filters);
  const tail = `${query ? `&${query}` : ''}`;
  return {
    places: `/api/tiles/places/{z}/{x}/{y}?v=${encodeURIComponent(state.version)}&lang=${state.lang}${tail}`,
    works: `/api/tiles/works/{z}/{x}/{y}?v=${encodeURIComponent(state.version)}${tail}`,
  };
}

/** The colours of DeshMap's own ink in a theme (MapLibre cannot read CSS variables). */
export function dataPalette(theme: Theme) {
  const t = TOKENS[theme];
  return {
    ramp: rampColors(theme),
    // The ramp is laid over the paper; a little of it shows through so rivers still read.
    fillOpacity: theme === 'light' ? 0.78 : 0.7,
    hairline: theme === 'light' ? '#b9b09c' : '#45554d',
    // From the district zoom the outline is a darker ink on a paper-coloured casing, so it reads
    // on the darkest shading and on the palest, and over the roads (review round 3).
    hairlineNear: theme === 'light' ? '#857d6b' : '#8da096',
    hairlineCasing: theme === 'light' ? '#f6f3ea' : '#0e1512',
    accent: t.accent,
    casing: theme === 'light' ? '#ffffff' : t.bg,
    selectedCasing: theme === 'light' ? 'rgba(255,255,255,0.85)' : 'rgba(14,21,18,0.85)',
    chipText: t.fg,
    chipTextSelected: t['on-accent'],
    here: t.river,
  };
}

/**
 * The shading gives way as the map comes close: from street level the pins, the roads and the
 * basemap's own names are what a person reads, and a dark place would drown them.
 */
function fadeWithZoom(opacity: number): ExpressionSpecification {
  return ['interpolate', ['linear'], ['zoom'], 10, opacity, 12, opacity * 0.55, 14, opacity * 0.3];
}

function stageColorExpression(theme: Theme): ExpressionSpecification {
  const pairs = STAGE_KEYS.flatMap((stage) => [stage, stageHex(stage, theme)]);
  return ['match', ['get', WORK_PROPS.stage], ...pairs, stageHex('planned', theme)] as unknown as ExpressionSpecification;
}

/** Open tenders on top, then work going on, then the rest: what matters now is never hidden under the past. */
const STAGE_ORDER: ExpressionSpecification = [
  'match',
  ['get', WORK_PROPS.stage],
  'tender_open',
  0,
  'overdue',
  1,
  'under_way',
  2,
  'completion_unpublished',
  3,
  'tender_closed',
  4,
  'planned',
  5,
  'completed',
  6,
  7,
];

function fillColor(state: DataLayerState): ExpressionSpecification {
  const ramp = dataPalette(state.theme).ramp;
  const key = rampProp(state.filters.metric ?? DEFAULT_METRIC);
  return ['match', ['get', key], 0, ramp[0], 1, ramp[1], 2, ramp[2], 3, ramp[3], 4, ramp[4], 'rgba(0,0,0,0)'];
}

function rampFilter(state: DataLayerState, noData: boolean): FilterSpecification {
  const key = rampProp(state.filters.metric ?? DEFAULT_METRIC);
  return noData ? ['==', ['get', key], -1] : ['>=', ['get', key], 0];
}

type ChipLayer = 'tiers' | 'local' | 'selected';

/**
 * Every place's chip but the selected one's (that one comes from the page: selectedChipData):
 * districts in one layer, the other tiers in another (chipLayout).
 */
function chipFilter(state: DataLayerState, layer: ChipLayer): FilterSpecification {
  const has: FilterSpecification = ['has', labelProp(state.filters.metric ?? DEFAULT_METRIC)];
  if (layer === 'selected') return has;
  const district: FilterSpecification = ['==', ['get', PLACE_PROPS.tier], 'district'];
  return ['all', has, ['!', isSelectedPlace(state)], layer === 'local' ? ['!', district] : district];
}

function isSelectedPlace(state: DataLayerState): ExpressionSpecification {
  return ['==', ['get', PLACE_PROPS.id], state.selectedPlaceId ?? ''];
}

/**
 * A chip stands on its own place: exactly at the label point (inside the outline). Never beside it:
 * a chip moved a whole chip-width sideways stood on the neighbour (Dhaka's number over Khulna,
 * districts' numbers over India; review round 1, 9 Dec 2026), and a tap there chose the wrong place;
 * even half a line up or down put a small district's chip on its neighbour at zoom 6. Where there is
 * no room the chip gives way (the shading and the legend still tell; the towns keep their names).
 */
export function chipLayout(state: Pick<DataLayerState, 'filters' | 'theme' | 'fonts'>, layer: ChipLayer): Record<string, unknown> {
  const metric = state.filters.metric ?? DEFAULT_METRIC;
  return {
    'text-field': chipText(metric),
    'icon-image': imageId({ kind: 'chip', theme: state.theme, selected: layer === 'selected' }),
    // The darker places first: those are what the shading is about.
    'symbol-sort-key': chipSortKey(metric),
    'text-font': fontStack(state.fonts, 'Semibold'),
    // Bangla is never set below 13px (docs/DESIGN.md "Type").
    'text-size': 13,
    'text-line-height': 1.2,
    'icon-text-fit': 'both',
    'icon-text-fit-padding': [1, 7, 1, 7],
    // Districts, small at zoom 6: exactly on the label point, inside the outline (even half a line
    // up or down put a small district's chip on its neighbour; measured, review round 1). The
    // other tiers are each many chips tall where they are drawn (divisions below zoom 6, upazilas
    // and smaller from 7): half a line up or down, so a chip and its town's name can both be read.
    // Never sideways: a whole chip-width put Dhaka's number on Khulna.
    ...(layer === 'local'
      ? // A division (a fifth of the country on a phone) has room for a step above or below its capital's name.
        { 'text-variable-anchor': ['center', 'top', 'bottom'], 'text-radial-offset': ['match', ['get', PLACE_PROPS.tier], 'division', 1.6, 0.5] }
      : { 'text-anchor': 'center' }),

    ...(layer === 'selected' ? { 'text-overlap': 'always', 'icon-overlap': 'always' } : {}),
    // Room between chips: where they would crowd, the smaller ones give way.
    // Room between chips; at the country view (below zoom 6) the eight divisions need all of it.
    'text-padding': ['step', ['zoom'], 2, 6, 10],
  };
}

/**
 * The darker places first. The selected chip's point carries no ramp class (selectedChipData): 0,
 * not null, which MapLibre warns about and replaces with its own default.
 */
export function chipSortKey(metric: Metric): ExpressionSpecification {
  return ['-', 0, ['coalesce', ['get', rampProp(metric)], 0]];
}

/** A chip's words: the place's number in the chosen metric. */
function chipText(metric: Metric): ExpressionSpecification {
  return ['get', labelProp(metric)];
}

/** The selected place's chip as a point with the same properties a tile's label point has. */
function selectedChipData(chip: SelectedChip | null): GeoFeatureCollection {
  if (!chip) return EMPTY;
  const props: Record<string, unknown> = { [PLACE_PROPS.id]: chip.placeId };
  for (const metric of ['works', 'taka', 'per_person'] as const) if (chip[metric]) props[labelProp(metric)] = chip[metric];
  return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: chip.lngLat } }] };
}

function hereData(here: Here | null): GeoFeatureCollection {
  if (!here) return EMPTY;
  return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { accuracy: here.accuracy }, geometry: { type: 'Point', coordinates: here.lngLat } }] };
}

/** A chip's paint: hidden while the edge of the map or a control over it cuts it (hideCutChips). */
const CHIP_PAINT = (color: string) => {
  const shown: ExpressionSpecification = ['case', ['boolean', ['feature-state', CUT_STATE], false], 0, 1];
  return { 'text-color': color, 'text-opacity': shown, 'icon-opacity': shown };
};
const CUT_STATE = 'cut';

/**
 * The controls drawn over the map: the search pill and near-me (.dm-float-top), layers
 * (.dm-float-bottom), the sheet, the attribution and anything marked data-map-overlay (the legend,
 * the layers panel on a wide screen).
 * Class names, not new attributes: the map route's first load has no bytes to spare.
 */
export const MAP_OVERLAY_SELECTOR = '.dm-float-top > *, .dm-float-bottom > *, .dm-sheet, .dm-attribution, [data-map-overlay]';

const cutNow = new WeakMap<MapLibreMap, Set<string | number>>();
let measure: CanvasRenderingContext2D | null | undefined;

/** A chip's words in px, measured in the page's own semibold 13 px (the map's glyphs are the same faces). */
function chipTextWidth(text: string): number {
  if (measure === undefined) measure = document.createElement('canvas').getContext('2d');
  if (!measure) return text.length * 8;
  measure.font = `600 13px ${getComputedStyle(document.body).fontFamily}`;
  return measure.measureText(text).width;
}

/**
 * Hides the count chips that the edge of the map or a control over it cuts (review round 4: "৬১টি
 * কাজ" cut at the left edge read "১টি কাজ"). Run when the map comes to rest; a hidden chip keeps its
 * room, so the others do not move, and it takes no tap.
 */
function hideCutChips(map: MapLibreMap) {
  const layers = [LAYERS.chips, LAYERS.chipsLocal].filter((id) => map.getLayer(id));
  if (!layers.length || !map.getSource(SOURCES.places)) return;
  const metric = applied.get(map)?.metric ?? DEFAULT_METRIC;
  const frame = map.getCanvas().getBoundingClientRect();
  const overlays: Rect[] = [...map.getContainer().ownerDocument.querySelectorAll<HTMLElement>(MAP_OVERLAY_SELECTOR)]
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0)
    .map((r) => ({ left: r.left - frame.left, right: r.right - frame.left, top: r.top - frame.top, bottom: r.bottom - frame.top }));
  const lineHeight = 13 * 1.2;
  const chips: ChipBox[] = [];
  for (const f of map.queryRenderedFeatures({ layers })) {
    if (f.id === undefined || f.geometry.type !== 'Point') continue;
    const p = map.project(f.geometry.coordinates as [number, number]);
    const height = lineHeight + 2 + 2; // icon-text-fit-padding 1 + 1, and the pill's border
    // dm-chips-local steps a chip up or down by its radial offset (chipLayout) when the centre has no room
    const shift = f.layer.id === LAYERS.chipsLocal ? (f.properties[PLACE_PROPS.tier] === 'division' ? 1.6 : 0.5) * 13 + height / 2 : 0;
    chips.push({ id: f.id, x: p.x, y: p.y, width: chipTextWidth(String(f.properties[labelProp(metric)] ?? '')) + 14 + 2, height, shift });
  }
  const hidden = cutChips(chips, { width: frame.width, height: frame.height }, overlays);
  const before = cutNow.get(map) ?? new Set<string | number>();
  const target = (id: string | number) => ({ source: SOURCES.places, sourceLayer: SOURCE_LAYER.labels, id });
  for (const id of hidden) if (!before.has(id)) map.setFeatureState(target(id), { [CUT_STATE]: true });
  for (const id of before) if (!hidden.has(id)) map.setFeatureState(target(id), { [CUT_STATE]: false });
  cutNow.set(map, hidden);
}

/** Metres to pixels at the equator for zoom 0 with 512px tiles; MapLibre scales it by 2^zoom (exponential base 2). */
const METRES_PER_PIXEL_Z0 = 40_075_016.686 / 512;

const registered = new WeakSet<MapLibreMap>();

function isChipLayer(id: string): boolean {
  return (CHIP_LAYERS as readonly string[]).includes(id);
}

/** Click and hover, once per map (MapLibre keeps listeners across restyles). */
function listen(map: MapLibreMap, emit: EmitMapEvent) {
  if (registered.has(map)) return;
  registered.add(map);

  const present = (ids: string[]) => ids.filter((id) => map.getLayer(id));

  map.on('click', (event: MapMouseEvent) => {
    const { x, y } = event.point;
    const lngLat: LngLat = [event.lngLat.lng, event.lngLat.lat];
    // A finger is not a cursor: a work within 10 px of the tap counts; a place is the one under the
    // finger (chooseTap, review round 2).
    const chipLayers = present([...CHIP_LAYERS]);
    // A chip hidden because the edge cut it (hideCutChips) is not there to the finger either.
    const shown = (f: MapGeoJSONFeature) => !f.state?.[CUT_STATE];
    const around = (slack: number, layers: string[]) =>
      layers.length
        ? map.queryRenderedFeatures(
            [
              [x - slack, y - slack],
              [x + slack, y + slack],
            ],
            { layers },
          )
        : [];
    const near = [
      ...around(10, present([LAYERS.pins, LAYERS.roads, ...CHIP_LAYERS])).filter(shown),
      // the ring's own half counts already: what is drawn inside the box answers
      ...around(ABOUT_TAP - RING_SIZE / 2, present([LAYERS.about])),
    ];
    const key = (f: MapGeoJSONFeature) => `${f.layer.id}|${String(f.properties[PLACE_PROPS.id] ?? f.properties[WORK_PROPS.recordId])}`;
    const under = new Set(chipLayers.length ? map.queryRenderedFeatures(event.point, { layers: chipLayers }).filter(shown).map(key) : []);
    const hits = new Map<TapHit, MapGeoJSONFeature>();
    const hit = (f: MapGeoJSONFeature, distance: number): TapHit => {
      const h = { layer: f.layer.id, id: String(f.properties[PLACE_PROPS.id] ?? f.properties[WORK_PROPS.recordId] ?? ''), distance };
      hits.set(h, f);
      return h;
    };
    const away = (f: MapGeoJSONFeature) => {
      if (under.has(key(f))) return 0;
      if (f.geometry.type !== 'Point') return 10;
      const p = map.project(f.geometry.coordinates as [number, number]);
      return Math.max(1, Math.hypot(p.x - x, p.y - y));
    };
    const fills = map.queryRenderedFeatures(event.point, { layers: present([LAYERS.fill, LAYERS.noData]) });
    const choice = chooseTap(
      near.map((f) => hit(f, away(f))),
      fills.map((f) => hit(f, 0)),
      { pins: LAYERS.pins, roads: LAYERS.roads, about: LAYERS.about, chips: CHIP_LAYERS, chipSelected: LAYERS.chipSelected },
    );
    if (!choice) return;
    const chosen = hits.get(choice.hit)!;
    if (choice.kind === 'work') {
      const recordId: unknown = chosen.properties[WORK_PROPS.recordId];
      if (typeof recordId === 'string') emit('workClick', { recordId, lngLat, ...(chosen.layer.id === LAYERS.about ? { about: true } : {}) });
      return;
    }
    const place: MapGeoJSONFeature = chosen;
    const id = place.properties[PLACE_PROPS.id];
    if (typeof id !== 'string') return;
    // A chip has no outline of its own; the outline feature with the same id has the box and name.
    const outline =
      isChipLayer(place.layer.id) ? map.querySourceFeatures(SOURCES.places, { sourceLayer: SOURCE_LAYER.places, filter: ['==', ['get', PLACE_PROPS.id], id] })[0] : place;
    const tier = place.properties[PLACE_PROPS.tier];
    emit('placeClick', {
      placeId: id,
      tier: isPlaceTier(tier) ? tier : undefined,
      name: typeof outline?.properties[PLACE_PROPS.name] === 'string' ? (outline.properties[PLACE_PROPS.name] as string) : undefined,
      bbox: decodeBBox(outline?.properties[PLACE_PROPS.bbox]),
      lngLat,
    });
  });

  // A pointer over something that answers a click says so.
  let frame = 0;
  map.on('mousemove', (event: MapMouseEvent) => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const layers = present([LAYERS.pins, LAYERS.roads, LAYERS.about, ...CHIP_LAYERS, LAYERS.fill, LAYERS.noData]);
      const hit = layers.length > 0 && map.queryRenderedFeatures(event.point, { layers }).length > 0;
      map.getCanvas().style.cursor = hit ? 'pointer' : '';
    });
  });

  map.on('zoom', () => emit('zoom', map.getZoom()));
  // Hide the chips the edge or a control cuts: at rest (a resize or the sheet moving ends in idle
  // too), and a few times a second while the map draws, so a chip cut at the edge is not read
  // while a slow phone loads its tiles or after a pan (review round 5: ~3 s on slow 4G).
  map.on('idle', () => hideCutChips(map));
  map.on('render', atMostEvery(150, () => hideCutChips(map)));
  // and when a panel opens or closes over a map at rest (MapDialog)
  const overlaysChanged = () => hideCutChips(map);
  globalThis.document?.addEventListener(OVERLAYS_CHANGED, overlaysChanged);
  map.on('remove', () => globalThis.document?.removeEventListener(OVERLAYS_CHANGED, overlaysChanged));

  // A chosen marker's disc waits for the tile that holds the marker (a link opens before its tiles).
  map.on('idle', () => drawAboutDiscs(map));

  // Pictures are painted when a layer first asks for them (MapLibre 6: a resolver, not an event).
  map.setMissingStyleImageResolver((id) => {
    const image = parseImageId(id);
    if (!image || map.hasImage(id)) return;
    const ratio = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    const painted = paintImage(image, ratio);
    map.addImage(id, painted.data, {
      pixelRatio: painted.pixelRatio,
      ...(painted.stretchX ? { stretchX: painted.stretchX, stretchY: painted.stretchY, content: painted.content } : {}),
    });
  });
}

/** Adds DeshMap's sources and layers to a freshly loaded style (safe to run twice). */
export function addDataLayers(map: MapLibreMap, state: DataLayerState, emit: EmitMapEvent): void {
  listen(map, emit);
  if (map.getSource(SOURCES.places)) return;

  const palette = dataPalette(state.theme);
  const urls = tileUrls(state);
  const bounds = BASEMAP_BBOX;
  // A chip's id is its place's, so a chip cut by the edge can be hidden by feature-state (hideCutChips).
  map.addSource(SOURCES.places, {
    type: 'vector',
    tiles: [urls.places],
    minzoom: PLACES_MIN_ZOOM,
    maxzoom: PLACES_MAX_ZOOM,
    bounds,
    promoteId: { [SOURCE_LAYER.labels]: PLACE_PROPS.id },
  });
  map.addSource(SOURCES.works, { type: 'vector', tiles: [urls.works], minzoom: WORKS_MIN_ZOOM, maxzoom: WORKS_MAX_ZOOM, bounds });
  map.addSource(SOURCES.selected, { type: 'geojson', data: (state.selectedOutline ?? EMPTY) as never });
  map.addSource(SOURCES.selectedChip, { type: 'geojson', data: selectedChipData(state.selectedChip) as never });
  map.addSource(SOURCES.here, { type: 'geojson', data: hereData(state.here) as never });
  remember(map, state);

  const areas: LayerSpecification[] = [
    {
      id: LAYERS.fill,
      type: 'fill',
      source: SOURCES.places,
      'source-layer': SOURCE_LAYER.places,
      filter: rampFilter(state, false),
      paint: { 'fill-color': fillColor(state), 'fill-opacity': fadeWithZoom(palette.fillOpacity), 'fill-antialias': true },
    },
    {
      id: LAYERS.noData,
      type: 'fill',
      source: SOURCES.places,
      'source-layer': SOURCE_LAYER.places,
      filter: rampFilter(state, true),
      paint: { 'fill-pattern': imageId({ kind: 'hatch', theme: state.theme }), 'fill-opacity': fadeWithZoom(palette.fillOpacity) },
    },
    {
      id: LAYERS.lineCasing,
      type: 'line',
      source: SOURCES.places,
      'source-layer': SOURCE_LAYER.places,
      minzoom: 8.5,
      paint: { 'line-color': palette.hairlineCasing, 'line-width': 2.6, 'line-opacity': ['interpolate', ['linear'], ['zoom'], 8.5, 0, 9.2, 0.8] },
    },
    {
      id: LAYERS.line,
      type: 'line',
      source: SOURCES.places,
      'source-layer': SOURCE_LAYER.places,
      paint: {
        'line-color': ['step', ['zoom'], palette.hairline, 8.5, palette.hairlineNear],
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.5, 9, 0.8, 10, 1.25, 12, 1.25],
        'line-opacity': 0.9,
      },
    },
    {
      id: LAYERS.selectedFill,
      type: 'fill',
      source: SOURCES.selected,
      paint: { 'fill-color': palette.accent, 'fill-opacity': state.theme === 'light' ? 0.1 : 0.14 },
    },
  ];
  for (const layer of areas) map.addLayer(layer, ANCHOR_AREAS);

  const marks: LayerSpecification[] = [
    {
      id: LAYERS.selectedCasing,
      type: 'line',
      source: SOURCES.selected,
      layout: { 'line-join': 'round' },
      // 3 px on a 6 px casing: at 2 px a chosen district was hard to find among dark upazilas on a
      // desktop (review round 2)
      paint: { 'line-color': palette.selectedCasing, 'line-width': 6 },
    },
    {
      id: LAYERS.selectedLine,
      type: 'line',
      source: SOURCES.selected,
      layout: { 'line-join': 'round' },
      paint: { 'line-color': palette.accent, 'line-width': 3 },
    },
    {
      id: LAYERS.roadsSelected,
      type: 'line',
      source: SOURCES.works,
      'source-layer': SOURCE_LAYER.roads,
      filter: ['==', ['get', WORK_PROPS.recordId], state.selectedWork ?? ''],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': palette.accent, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 8, 14, 14], 'line-opacity': 0.35 },
    },
    {
      id: LAYERS.roadsCasing,
      type: 'line',
      source: SOURCES.works,
      'source-layer': SOURCE_LAYER.roads,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      // A road, not a river: a firm casing round a line wider than the basemap's own roads.
      paint: { 'line-color': palette.casing, 'line-width': roadWidth('casing') },
    },
    {
      id: LAYERS.roads,
      type: 'line',
      source: SOURCES.works,
      'source-layer': SOURCE_LAYER.roads,
      layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['-', 10, STAGE_ORDER] },
      // Dashed over the continuous casing: a blue "under way" line with a white casing winding
      // through a union read as a river beside the basemap's water (review round 4).
      paint: {
        'line-color': stageColorExpression(state.theme),
        'line-width': roadWidth('line'),
        'line-dasharray': ROAD_DASH,
      },
    },
    {
      // Under the basemap's names: a town's name keeps its room, and the chips take the rest.
      // Above the selected outline and the road lines, which struck through their words (review
      // round 5); under the pins ("hiding one would hide a work").
      id: LAYERS.chips,
      type: 'symbol',
      source: SOURCES.places,
      'source-layer': SOURCE_LAYER.labels,
      filter: chipFilter(state, 'tiers'),
      layout: chipLayout(state, 'tiers') as never,
      paint: CHIP_PAINT(palette.chipText),
    },
    {
      id: LAYERS.chipsLocal,
      type: 'symbol',
      source: SOURCES.places,
      'source-layer': SOURCE_LAYER.labels,
      filter: chipFilter(state, 'local'),
      layout: chipLayout(state, 'local') as never,
      paint: CHIP_PAINT(palette.chipText),
    },
    {
      id: LAYERS.pinsSelected,
      type: 'circle',
      source: SOURCES.works,
      'source-layer': SOURCE_LAYER.pins,
      filter: ['==', ['get', WORK_PROPS.recordId], state.selectedWork ?? ''],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, PIN_SIZE * 0.4, 13, PIN_SIZE * 0.75],
        'circle-color': palette.accent,
        'circle-opacity': 0.25,
        'circle-stroke-color': palette.accent,
        'circle-stroke-width': 2,
      },
    },
    {
      id: LAYERS.pins,
      type: 'symbol',
      source: SOURCES.works,
      'source-layer': SOURCE_LAYER.pins,
      layout: {
        // a pin matched to an institution or picked by agent readings has a dotted ring (images.ts)
        'icon-image': ['concat', 'dm-pin:', state.theme, ':', ['get', WORK_PROPS.stage], ':', ['get', WORK_PROPS.workType],
                       ['case', ['in', ['coalesce', ['get', WORK_PROPS.basis], ''], ['literal', DOTTED_BASES]], ':dot', '']],
        'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.55, 13, 1],
        // Every exact place is drawn, even where pins crowd: hiding one would hide a work.
        'icon-overlap': 'always',
        'symbol-sort-key': STAGE_ORDER,
      },
    },
    {
      id: LAYERS.hereHalo,
      type: 'circle',
      source: SOURCES.here,
      paint: {
        // The accuracy circle, in metres on the ground at Bangladesh's latitude (cos 23.7° ≈ 0.916).
        'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 0, ['/', ['get', 'accuracy'], METRES_PER_PIXEL_Z0 * 0.916], 22, ['/', ['*', ['get', 'accuracy'], 4194304], METRES_PER_PIXEL_Z0 * 0.916]],
        'circle-color': palette.here,
        'circle-opacity': 0.12,
        'circle-stroke-color': palette.here,
        'circle-stroke-width': 1,
        'circle-stroke-opacity': 0.4,
      },
    },
    {
      id: LAYERS.here,
      type: 'circle',
      source: SOURCES.here,
      paint: { 'circle-radius': 7, 'circle-color': palette.here, 'circle-stroke-color': palette.casing, 'circle-stroke-width': 2.5 },
    },
  ];
  for (const layer of marks) map.addLayer(layer, ANCHOR_MARKS);

  // The selected place's chip goes on top of everything, at every zoom: its words are the sheet's.
  map.addLayer({
    id: LAYERS.chipSelected,
    type: 'symbol',
    source: SOURCES.selectedChip,
    filter: chipFilter(state, 'selected'),
    layout: chipLayout(state, 'selected') as never,
    paint: { 'text-color': palette.chipTextSelected },
  });
  if (state.about) addAboutLayers(map, state);
}

/* ───────────────────────── "about here" markers ───────────────────────── */

/** The chosen work whose discs are drawn, and round which of its markers. */
const discs = new WeakMap<MapLibreMap, { work: string | null; points: MarkPoint[] }>();

/**
 * The ring's two symbol layers, both on the works tiles' "about" layer: no other source, no other
 * tile. MapLibre places symbols layer by layer from the top of the stack down, and a symbol placed
 * later gives way to one placed earlier unless its overlap is "always" (6.21: pauseable_placement.ts,
 * collision_index.ts). The base-map names lie above all of DeshMap's marks, so a ring with overlap
 * "never" lost to any name over it: not drawn, and a tap there opened the union (AH6 review).
 * - `ring` is what is seen and tapped: below roads, chips and pins (A3), overlap "always" so nothing
 *   hides it, placement ignored so it takes no room from what is placed after it.
 *   queryRenderedFeatures still finds it: ignored boxes keep a grid of their own.
 * - `room` is never seen (opacity 0): the same picture high in the stack, placed before the names and
 *   not ignored, so a name that would lie over a ring gives way. The ring itself never moves.
 */
export function aboutRingLayers(theme: Theme): { ring: SymbolLayerSpecification; room: SymbolLayerSpecification } {
  const base = { type: 'symbol', source: SOURCES.works, 'source-layer': SOURCE_LAYER.about, minzoom: ABOUT_MIN_ZOOM } as const;
  const image: ExpressionSpecification = ['concat', 'dm-ring:', theme, ':', ['get', ABOUT_PROPS.stage]];
  return {
    ring: { ...base, id: LAYERS.about, layout: { 'icon-image': image, 'icon-overlap': 'always', 'icon-ignore-placement': true, 'symbol-sort-key': STAGE_ORDER } },
    // padding 0: the ring's own 18 px box, and no more, is taken from the labels
    room: { ...base, id: LAYERS.aboutRoom, layout: { 'icon-image': image, 'icon-overlap': 'always', 'icon-padding': 0 }, paint: { 'icon-opacity': 0 } },
  };
}

/**
 * The disc and the ring lie above the shading and the outlines and below every road line, chip and pin:
 * "about here" never covers anything exact (A3). The ring is always drawn, and base-map names give way
 * to it (aboutRingLayers).
 */
function addAboutLayers(map: MapLibreMap, state: DataLayerState) {
  discs.delete(map);
  map.addSource(SOURCES.aboutDisc, { type: 'geojson', data: EMPTY as never });
  map.addLayer(
    {
      id: LAYERS.aboutDisc,
      type: 'fill',
      source: SOURCES.aboutDisc,
      minzoom: ABOUT_MIN_ZOOM,
      paint: { 'fill-color': stageColorExpression(state.theme), 'fill-opacity': 0.1 },
    },
    LAYERS.roadsSelected,
  );
  map.addLayer(
    {
      id: LAYERS.aboutDiscEdge,
      type: 'line',
      source: SOURCES.aboutDisc,
      minzoom: ABOUT_MIN_ZOOM,
      paint: { 'line-color': stageColorExpression(state.theme), 'line-width': 1, 'line-dasharray': [4, 4], 'line-opacity': 0.8 },
    },
    LAYERS.roadsSelected,
  );
  const { ring, room } = aboutRingLayers(state.theme);
  map.addLayer(ring, LAYERS.roadsSelected);
  // under the selected place's chip, the top layer: above every base-map label
  map.addLayer(room, LAYERS.chipSelected);
}

function removeAboutLayers(map: MapLibreMap) {
  for (const id of [LAYERS.aboutRoom, LAYERS.about, LAYERS.aboutDiscEdge, LAYERS.aboutDisc]) map.removeLayer(id);
  map.removeSource(SOURCES.aboutDisc);
  discs.delete(map);
}

/**
 * The disc of the chosen work's markers (a work with two institutions has two), from the tiles the
 * map holds. A disc once drawn stays while its work is chosen, also when the tile has left the screen.
 */
function drawAboutDiscs(map: MapLibreMap) {
  const now = applied.get(map);
  if (!now?.about || !map.getSource(SOURCES.aboutDisc)) return;
  let drawn = discs.get(map);
  if (!drawn || drawn.work !== now.aboutWork) {
    if (drawn?.points.length) setGeo(map, SOURCES.aboutDisc, EMPTY);
    discs.set(map, (drawn = { work: now.aboutWork, points: [] }));
  }
  if (!drawn.work) return;
  const found = map
    .querySourceFeatures(SOURCES.works, { sourceLayer: SOURCE_LAYER.about, filter: ['==', ['get', ABOUT_PROPS.recordId], drawn.work] })
    .flatMap((f): MarkPoint[] => (f.geometry.type === 'Point' ? [{ at: f.geometry.coordinates as LngLat, stage: String(f.properties[ABOUT_PROPS.stage]) }] : []));
  if (addNewPoints(drawn.points, found)) setGeo(map, SOURCES.aboutDisc, { type: 'FeatureCollection', features: drawn.points.map((p) => aboutDisc(p.at, p.stage)) });
}

/* ───────────────────────── changes after the layers exist ───────────────────────── */

interface Applied {
  places: string;
  works: string;
  metric: Metric;
  selectedPlaceId: string | null;
  outline: GeoFeature | null;
  selectedWork: string | null;
  chip: SelectedChip | null;
  about: boolean;
  aboutWork: string | null;
  here: Here | null;
}

const applied = new WeakMap<MapLibreMap, Applied>();

function remember(map: MapLibreMap, state: DataLayerState) {
  const urls = tileUrls(state);
  applied.set(map, {
    places: urls.places,
    works: urls.works,
    metric: state.filters.metric ?? DEFAULT_METRIC,
    selectedPlaceId: state.selectedPlaceId,
    outline: state.selectedOutline,
    selectedWork: state.selectedWork,
    chip: state.selectedChip,
    about: state.about,
    aboutWork: state.aboutWork,
    here: state.here,
  });
}

function setGeo(map: MapLibreMap, source: string, data: GeoData) {
  void (map.getSource(source) as GeoJSONSource | undefined)?.setData(data as never);
}

/** Brings the layers in line with the state, touching only what changed. */
export function applyDataState(map: MapLibreMap, state: DataLayerState): void {
  const before = applied.get(map);
  if (!before || !map.getSource(SOURCES.places)) return;
  const urls = tileUrls(state);
  const metric = state.filters.metric ?? DEFAULT_METRIC;

  if (urls.places !== before.places) (map.getSource(SOURCES.places) as VectorTileSource).setTiles([urls.places]);
  if (urls.works !== before.works) (map.getSource(SOURCES.works) as VectorTileSource).setTiles([urls.works]);

  if (metric !== before.metric) {
    map.setFilter(LAYERS.fill, rampFilter(state, false));
    map.setFilter(LAYERS.noData, rampFilter(state, true));
    map.setPaintProperty(LAYERS.fill, 'fill-color', fillColor(state));
    for (const id of CHIP_LAYERS) {
      map.setLayoutProperty(id, 'text-field', chipText(metric));
      map.setLayoutProperty(id, 'symbol-sort-key', chipSortKey(metric));
    }
  }
  if (metric !== before.metric || state.selectedPlaceId !== before.selectedPlaceId) {
    map.setFilter(LAYERS.chips, chipFilter(state, 'tiers'));
    map.setFilter(LAYERS.chipsLocal, chipFilter(state, 'local'));
    map.setFilter(LAYERS.chipSelected, chipFilter(state, 'selected'));
  }
  if (state.selectedOutline !== before.outline) setGeo(map, SOURCES.selected, state.selectedOutline ?? EMPTY);
  if (state.selectedWork !== before.selectedWork) {
    map.setFilter(LAYERS.pinsSelected, ['==', ['get', WORK_PROPS.recordId], state.selectedWork ?? '']);
    map.setFilter(LAYERS.roadsSelected, ['==', ['get', WORK_PROPS.recordId], state.selectedWork ?? '']);
  }
  if (state.selectedChip !== before.chip) setGeo(map, SOURCES.selectedChip, selectedChipData(state.selectedChip));
  if (state.here !== before.here) setGeo(map, SOURCES.here, hereData(state.here));
  if (state.about !== before.about) {
    if (state.about) addAboutLayers(map, state);
    else removeAboutLayers(map);
  }
  remember(map, state);
  if (state.about && (!before.about || state.aboutWork !== before.aboutWork)) drawAboutDiscs(map);
}
