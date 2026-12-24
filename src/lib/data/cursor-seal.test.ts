import { describe, expect, it, vi } from 'vitest';
import { MAX_FEED_PAGES, MAX_FEED_PAGES_COUNTRY, maxFeedPages, openCursor, sealCursor } from './cursor-seal';

const RAW = 'WzAsIjIwMjYtMTItMDEiLCIxMjMiXQ';
const PLACE = 'place:U-1:under_way:';

describe('sealed feed cursors (card ND1)', () => {
  it('opens a cursor it sealed, with the pages shown before it', () => {
    const c = sealCursor(RAW, PLACE, 1)!;
    expect(c.startsWith(`${RAW}.1.`)).toBe(true);
    expect(openCursor(c, PLACE)).toEqual({ raw: RAW, depth: 1 });
  });
  it('refuses a cursor for another list, an edited depth, or an edited position', () => {
    const c = sealCursor(RAW, PLACE, 3)!;
    expect(openCursor(c, 'place:U-1:completed:')).toBeNull();
    expect(openCursor(c, 'firm:1')).toBeNull();
    expect(openCursor(c.replace('.3.', '.1.'), PLACE)).toBeNull();
    expect(openCursor(`x${c}`, PLACE)).toBeNull();
    expect(openCursor(RAW, PLACE)).toBeNull(); // an unsealed cursor (before ND1) no longer opens a page
    expect(openCursor(null, PLACE)).toBeNull();
    expect(openCursor('', PLACE)).toBeNull();
  });
  it('ends a list after ten pages, the whole country after five', () => {
    expect(maxFeedPages(PLACE)).toBe(MAX_FEED_PAGES);
    expect(maxFeedPages('place:BD:tender_open:stage=tender')).toBe(MAX_FEED_PAGES_COUNTRY);
    expect(maxFeedPages('firm:12')).toBe(MAX_FEED_PAGES);
    expect(sealCursor(RAW, PLACE, MAX_FEED_PAGES - 1)).not.toBeNull();
    expect(sealCursor(RAW, PLACE, MAX_FEED_PAGES)).toBeNull();
    expect(sealCursor(RAW, 'place:BD:under_way:', MAX_FEED_PAGES_COUNTRY)).toBeNull();
    expect(sealCursor(null, PLACE, 1)).toBeNull();
  });
  it('refuses a depth past the list or below one', () => {
    const sig = sealCursor(RAW, PLACE, 4)!.split('.')[2];
    expect(openCursor(`${RAW}.${MAX_FEED_PAGES}.${sig}`, PLACE)).toBeNull();
    expect(openCursor(`${RAW}.0.${sig}`, PLACE)).toBeNull();
  });

  it('refuses to seal or open in production without DESHMAP_SESSION_KEY (no public fallback key)', () => {
    const c = sealCursor(RAW, PLACE, 1)!;
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('DESHMAP_SESSION_KEY', '');
    try {
      expect(() => sealCursor(RAW, PLACE, 1)).toThrow(/DESHMAP_SESSION_KEY/);
      expect(() => openCursor(c, PLACE)).toThrow(/DESHMAP_SESSION_KEY/);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
