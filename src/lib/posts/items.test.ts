// What a page asks for its posts (docs/specs/network-3-posts, card 5a). The reading itself and the
// strips are tested beside a database: read.int.test.ts, strip.int.test.ts.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { translator } from '../i18n/messages';
import type { PageRef, PostList, PostView, Strip } from './types';

const reads = vi.hoisted(() => ({ on: true, viewer: null as { accountId: string } | null, account: vi.fn(), list: vi.fn(), count: vi.fn(), one: vi.fn(), strips: vi.fn() }));
vi.mock('./live', () => ({ postsLive: () => reads.on }));
vi.mock('../auth/session', () => ({ currentAccount: reads.account }));
vi.mock('./read', () => ({ postsOfPage: reads.list, postsCount: reads.count, getPost: reads.one }));
vi.mock('./strip', () => ({ stripsOf: reads.strips }));

const { pagePosts, postAt, postItemList, postItems } = await import('./items');

const page: PageRef = { kind: 'work', id: 'C-1' };
const reader = { lang: 'en', t: translator('en') } as const;
const strip: Strip = { kind: 'work', href: '/w/C-1', stage: 'under_way', workType: 'road' };
const view = (id: string): PostView => ({
  id, state: 'public', name: 'Test', mark: 1, mine: false, at: '2026-12-25T00:00:00.000Z',
  page: { ...page, titleBn: 'ক', titleEn: 'A', gone: false }, stageThen: null, planStaleThen: false, body: id, photos: [], likes: 0, liked: false, comments: 0, readAt: 0,
});

beforeEach(() => {
  vi.clearAllMocks();
  reads.on = true;
  reads.viewer = null;
  reads.account.mockImplementation(async () => reads.viewer);
  reads.list.mockResolvedValue({ posts: [view('a')], next: null } satisfies PostList);
  reads.strips.mockImplementation(async (posts: unknown[]) => posts.map(() => strip));
});

describe('posts ready to draw', () => {
  it('each keeps its place and gets its own strip; null where its page is gone', async () => {
    reads.strips.mockResolvedValue([strip, null]);
    const views = [view('a'), view('b')];
    expect(await postItems(views, reader)).toEqual([{ ...views[0], strip }, { ...views[1], strip: null }]);
    expect(reads.strips).toHaveBeenCalledExactlyOnceWith(views, reader);
  });

  it('none asks nothing', async () => {
    expect(await postItems([], reader)).toEqual([]);
    expect(reads.strips).not.toHaveBeenCalled();
  });

  it('a list keeps where it goes on, or that it has ended', async () => {
    expect(await postItemList({ posts: [view('a')], next: 'n' }, reader)).toEqual({ posts: [{ ...view('a'), strip }], next: 'n' });
    expect(await postItemList({ posts: [], next: null, ended: true }, reader)).toEqual({ posts: [], next: null, ended: true });
  });
});

describe('the posts of a page', () => {
  it('a list that is whole is its own count', async () => {
    expect(await pagePosts(page, reader)).toMatchObject({ page, count: 1, first: { next: null } });
    expect(reads.count).not.toHaveBeenCalled();
  });

  it('with older ones all of them are counted', async () => {
    reads.list.mockResolvedValue({ posts: [view('a')], next: 'n' } satisfies PostList);
    reads.count.mockResolvedValue(57);
    expect(await pagePosts(page, reader)).toMatchObject({ count: 57, first: { next: 'n' } });
  });

  it('are read as the member who asks', async () => {
    reads.viewer = { accountId: 'me' };
    await pagePosts(page, reader);
    expect(reads.list).toHaveBeenCalledExactlyOnceWith(page, { viewer: reads.viewer });
  });

  it('are not asked for while posts are off', async () => {
    reads.on = false;
    expect(await pagePosts(page, reader)).toBeNull();
    expect(reads.list).not.toHaveBeenCalled();
  });

  it('that cannot be read leave the page without them, and say so in the log', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    reads.list.mockRejectedValue(new Error('no database'));
    expect(await pagePosts(page, reader)).toBeNull();
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});

describe('the post at an address', () => {
  const ID = 'e2e_-0123456789ABCDEFg';

  it('is read as who asks, and has its strip', async () => {
    reads.viewer = { accountId: 'me' };
    reads.one.mockResolvedValue(view(ID));
    expect(await postAt(ID, reader)).toEqual({ ...view(ID), strip });
    expect(reads.one).toHaveBeenCalledExactlyOnceWith(ID, reads.viewer);
  });

  it.each(['hidden', 'removed', null])('%s: that alone, and nothing more is looked up', async (answer) => {
    reads.one.mockResolvedValue(answer);
    expect(await postAt(ID, reader)).toBe(answer);
    expect(reads.strips).not.toHaveBeenCalled();
  });

  it.each(['', 'x', ID.slice(1), `${ID}A`, `${ID}\n`, `${ID.slice(1)}.`, `${ID.slice(1)}ক`, '../../../../../etc/pwd', "1' or '1'='1' or 'a'='a"])('%j is no id: not there, and nobody is asked, not even who reads', async (address) => {
    expect(await postAt(address, reader)).toBeNull();
    expect(reads.account).not.toHaveBeenCalled();
    expect(reads.one).not.toHaveBeenCalled();
  });

  it('is not there while posts are off', async () => {
    reads.on = false;
    expect(await postAt(ID, reader)).toBeNull();
    expect(reads.one).not.toHaveBeenCalled();
  });
});
