// Rules of the basemap route (src/app/basemap/[...path]/route.ts), kept pure for tests.

/**
 * The tile server's path for a basemap address, or null when it is not a tile:
 * ["bd-20261208", "7", "95", "56.mvt"] → "/bd-20261208/7/95/56.mvt". Only a tileset name and
 * three numbers pass, so nothing else on the tile server can be reached through the site.
 */
export function basemapUpstreamPath(segments: readonly string[]): string | null {
  if (segments.length !== 4) return null;
  const [tileset, z, x, yFile] = segments;
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(tileset)) return null;
  const m = /^(\d{1,7})\.(mvt|pbf)$/.exec(yFile);
  if (!m || !/^\d{1,2}$/.test(z) || !/^\d{1,7}$/.test(x)) return null;
  const zoom = Number(z);
  const max = 2 ** zoom;
  if (zoom > 22 || Number(x) >= max || Number(m[1]) >= max) return null;
  return `/${tileset}/${zoom}/${Number(x)}/${Number(m[1])}.${m[2]}`;
}

/**
 * A tile never changes while its tileset keeps its name (the extract's date is in it), so a found
 * or empty tile is kept a year; private while the preview gate is on, so no shared cache hands it
 * to someone without the key. Errors are not kept.
 */
export function basemapCacheControl(status: number, previewKey: string | undefined): string {
  if (status !== 200 && status !== 204) return 'no-store';
  return `${previewKey ? 'private' : 'public'}, max-age=31536000, immutable`;
}

/** Whether a request's Accept-Encoding takes gzip (not "gzip;q=0"). */
export function acceptsGzip(header: string | null): boolean {
  if (!header) return false;
  return header.split(',').some((part) => {
    const [name, ...params] = part.trim().toLowerCase().split(';');
    if (name.trim() !== 'gzip' && name.trim() !== '*') return false;
    const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    return !q || Number(q.slice(2)) > 0;
  });
}
