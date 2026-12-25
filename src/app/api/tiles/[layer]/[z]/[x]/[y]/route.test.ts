// What the works tiles' route must do around the "about here" markers (docs/specs/about-here, A1): a
// tile cut with markers is never served once they may not show, and a table that goes between the
// look and the cut is looked up again, not a failed tile. The route and its tile cache are the real
// ones; the database, and what a tile holds, are made up.

import type { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AboutSource } from '@/lib/data/about';

const mocks = vi.hoisted(() => ({ aboutSource: vi.fn(), worksTile: vi.fn() }));
vi.mock('@/lib/db', () => ({ sql: () => Promise.reject(new Error('no database here')) }));
vi.mock('@/lib/http/rate-limit', () => ({ rateLimit: async () => ({ allowed: true, retryAfterSec: 0 }) }));
vi.mock('@/lib/map/server/data', () => ({ mapClock: () => ({ today: '2026-12-25' }), mapDataVersion: async () => 'same-build' }));
vi.mock('@/lib/map/server/camera', () => ({ cameraTile: vi.fn() }));
vi.mock('@/lib/map/server/tiles', () => ({ placesTile: vi.fn(), worksTile: mocks.worksTile }));
vi.mock('@/lib/data/about', async (original) => ({ ...(await original<typeof import('@/lib/data/about')>()), aboutSource: mocks.aboutSource }));

import { NO_ABOUT } from '@/lib/data/about';
import { GET } from './route';

const table = (tag: string): AboutSource => ({ kind: 'table', tag });
const missing = () => Object.assign(new Error('relation "pub.work_about" does not exist'), { code: '42P01' });

async function tile(z = 12): Promise<{ status: number; body: string }> {
  const request = { headers: new Headers(), nextUrl: new URL(`http://deshmap.test/api/tiles/works/${z}/3/3`) } as unknown as NextRequest;
  const response = await GET(request, { params: Promise.resolve({ layer: 'works', z: String(z), x: '3', y: '3' }) });
  return { status: response.status, body: await response.text() };
}

beforeEach(() => {
  globalThis.__deshmapTileCache = undefined;
  mocks.aboutSource.mockReset();
  mocks.worksTile.mockReset();
  mocks.worksTile.mockImplementation(async (...args: unknown[]) => new TextEncoder().encode(`markers:${(args[5] as AboutSource).tag || 'none'}`));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('the works tiles and the "about here" markers', () => {
  it('never answers with a tile cut for another state of the markers, in the same build', async () => {
    for (const source of [NO_ABOUT, table('about-1'), NO_ABOUT, table('about-2'), table('about-1')]) {
      mocks.aboutSource.mockResolvedValue(source);
      expect(await tile()).toEqual({ status: 200, body: `markers:${source.tag || 'none'}` });
    }
    // and each state's tile is cut once
    expect(mocks.worksTile).toHaveBeenCalledTimes(3);
  });

  it('looks again when the table went after the look, and serves the tile without markers', async () => {
    mocks.aboutSource.mockResolvedValueOnce(table('about-1')).mockResolvedValue(NO_ABOUT);
    mocks.worksTile.mockRejectedValueOnce(missing());
    expect(await tile()).toEqual({ status: 200, body: 'markers:none' });
    expect(mocks.aboutSource).toHaveBeenCalledTimes(2);
  });

  it('looks again once only, and not for another error', async () => {
    mocks.aboutSource.mockResolvedValue(table('about-1'));
    mocks.worksTile.mockRejectedValue(missing());
    expect((await tile()).status).toBe(503);
    expect(mocks.worksTile).toHaveBeenCalledTimes(2);
    mocks.worksTile.mockClear();
    mocks.worksTile.mockRejectedValue(new Error('other'));
    expect((await tile()).status).toBe(503);
    expect(mocks.worksTile).toHaveBeenCalledTimes(1);
  });

  it('does not ask about markers below their zoom', async () => {
    expect((await tile(11)).body).toBe('markers:none');
    expect(mocks.aboutSource).not.toHaveBeenCalled();
  });
});
