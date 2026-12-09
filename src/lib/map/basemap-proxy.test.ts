import { describe, expect, it } from 'vitest';
import { acceptsGzip, basemapCacheControl, basemapUpstreamPath } from './basemap-proxy';

// Review round 4 (10 Dec 2026): basemap tiles had no Cache-Control and none of the site's headers.
describe('basemapUpstreamPath', () => {
  it('passes a tile address on', () => {
    expect(basemapUpstreamPath(['bd-20261208', '7', '95', '56.mvt'])).toBe('/bd-20261208/7/95/56.mvt');
    expect(basemapUpstreamPath(['bd', '0', '0', '0.pbf'])).toBe('/bd/0/0/0.pbf');
  });
  it('refuses anything that is not a tile of a named tileset', () => {
    expect(basemapUpstreamPath(['bd-20261208.json'])).toBeNull();
    expect(basemapUpstreamPath(['..', '7', '95', '56.mvt'])).toBeNull();
    expect(basemapUpstreamPath(['bd', '7', '95', '56.png'])).toBeNull();
    expect(basemapUpstreamPath(['bd', '7', '128', '56.mvt'])).toBeNull(); // x beyond 2^7
    expect(basemapUpstreamPath(['bd', '23', '1', '1.mvt'])).toBeNull();
    expect(basemapUpstreamPath(['bd', '7', '95', '56.mvt', 'x'])).toBeNull();
  });
});

describe('basemapCacheControl', () => {
  it('keeps tiles a year, privately while the site is private, and never keeps an error', () => {
    expect(basemapCacheControl(200, undefined)).toBe('public, max-age=31536000, immutable');
    expect(basemapCacheControl(204, 'k')).toBe('private, max-age=31536000, immutable');
    expect(basemapCacheControl(502, undefined)).toBe('no-store');
  });
});

// Review round 5: the tile server's gzip is passed through to a client that takes it.
describe('acceptsGzip', () => {
  it('reads Accept-Encoding as browsers and curl send it', () => {
    expect(acceptsGzip('gzip, deflate, br, zstd')).toBe(true);
    expect(acceptsGzip('br;q=1.0, gzip;q=0.8, *;q=0.1')).toBe(true);
    expect(acceptsGzip('*')).toBe(true);
    expect(acceptsGzip('identity')).toBe(false);
    expect(acceptsGzip('gzip;q=0, br')).toBe(false);
    expect(acceptsGzip('')).toBe(false);
    expect(acceptsGzip(null)).toBe(false);
  });
});
