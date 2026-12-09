import { describe, expect, it } from 'vitest';
import { basemapCacheControl, basemapUpstreamPath } from './basemap-proxy';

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
