import { beforeEach, expect, it, vi } from 'vitest';
import { translator } from '@/lib/i18n/messages';
import { postsLive } from '@/lib/posts/live';
import { postsOfPage } from '@/lib/posts/read';
import type { PageRef } from '@/lib/posts/types';
import { latestPosts } from './MapSheetPosts';

// When the map's sheet asks for posts, and what it does without them (docs/specs/network-3-posts,
// C26). What it shows and the way to the page: e2e/net3-map-sheet.spec.ts.

vi.mock('@/lib/posts/live', () => ({ postsLive: vi.fn() }));
vi.mock('@/lib/posts/read', () => ({ postsOfPage: vi.fn() }));
vi.mock('@/lib/posts/items', () => ({ postItems: (views: unknown) => Promise.resolve(views) }));

const PLACE: PageRef = { kind: 'place', id: 'U-166' };
const reader = { lang: 'bn', t: translator('bn') } as const;

beforeEach(() => {
  vi.mocked(postsLive).mockReset().mockReturnValue(true);
  vi.mocked(postsOfPage).mockReset().mockResolvedValue({ posts: [], next: null });
});

it('asks once, for three', async () => {
  expect(await latestPosts(PLACE, reader)).toEqual([]);
  expect(vi.mocked(postsOfPage).mock.calls).toEqual([[PLACE, { limit: 3 }]]);
});

it('asks nothing while posts are off, nor for the sheet of the country', async () => {
  expect(await latestPosts(null, reader)).toEqual([]);
  vi.mocked(postsLive).mockReturnValue(false);
  expect(await latestPosts(PLACE, reader)).toEqual([]);
  expect(postsOfPage).not.toHaveBeenCalled();
});

it('leaves the sheet as it is when the posts cannot be read, and says so in the log', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(postsOfPage).mockRejectedValue(new Error('no database'));
  expect(await latestPosts(PLACE, reader)).toEqual([]);
  expect(log).toHaveBeenCalledOnce();
  log.mockRestore();
});
