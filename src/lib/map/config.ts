// Where the map looks and where its tiles come from.

export type LngLat = [lng: number, lat: number];
/** [west, south, east, north] */
export type BBox = [west: number, south: number, east: number, north: number];

/** The country, mainland and islands (St Martin's in the south, Tetulia in the north). */
export const BANGLADESH_BBOX: BBox = [88.0, 20.55, 92.7, 26.65];

/** What the basemap extract covers (`pmtiles show`); nothing is drawn outside it from zoom 7 up. */
export const BASEMAP_BBOX: BBox = [87.9, 20.4, 92.8, 26.75];

/**
 * What is drawn at zoom 6: the extract keeps whole tiles, and the four zoom-6 tiles that touch the
 * box reach this far (x 47–48, y 27–28). At zoom 5 the tiles reach further than the camera can go.
 */
export const BASEMAP_Z6_BBOX: BBox = [84.375, 16.64, 95.625, 27.05];

/**
 * How far the camera may wander. Wide enough that the whole country still fits on a tall phone and
 * on a very wide monitor (the viewport must stay inside these bounds), narrow enough that nobody
 * gets lost in an empty ocean.
 */
export const CAMERA_BBOX: BBox = [82.0, 15.5, 99.0, 31.5];

export const MIN_ZOOM = 5;
export const MAX_ZOOM = 18;
/** The extract holds tiles up to this zoom; beyond it MapLibre enlarges them. */
export const BASEMAP_MAX_ZOOM = 14;

/** Camera moves are eased and short (docs/DESIGN.md "The map": ≤ 700 ms, never bounce). */
export const CAMERA_MS = 600;

export const BASEMAP_SOURCE = 'basemap';

const DEFAULT_BASEMAP_URL = '/basemap';
const DEFAULT_TILESET = 'bd-20261208';

/**
 * The tile URL template the browser uses. DESHMAP_BASEMAP_URL is the public prefix of the tile
 * server (`pmtiles serve`, served same-origin under /basemap by src/app/basemap/[...path]/route.ts;
 * another value must be a full URL); the tileset is
 * the name of the .pmtiles file it serves, so a new extract can be switched to without a deploy.
 * Server only: the page passes the result to the map as a prop.
 */
export function basemapTileUrl(env: Record<string, string | undefined> = process.env): string {
  const base = (env.DESHMAP_BASEMAP_URL || DEFAULT_BASEMAP_URL).replace(/\/+$/, '');
  const tileset = env.DESHMAP_BASEMAP_TILESET || DEFAULT_TILESET;
  return `${base}/${encodeURIComponent(tileset)}/{z}/{x}/{y}.mvt`;
}

export function insideBBox([lng, lat]: LngLat, [west, south, east, north]: BBox): boolean {
  return lng >= west && lng <= east && lat >= south && lat <= north;
}
