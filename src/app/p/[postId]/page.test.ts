// What the page of a post says of itself to a search engine and to a chat (docs/specs/network-3-posts,
// C28, C36, C73), whoever asks. The tags as they arrive: e2e/net3-post-page.spec.ts.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { translator } from '@/lib/i18n/messages';
import type { PostItem, PostState } from '@/lib/posts/types';

const asked = vi.hoisted(() => ({ post: vi.fn(), lang: 'en' as 'bn' | 'en' }));
vi.mock('@/lib/posts/items', () => ({ postAt: asked.post }));
vi.mock('@/lib/i18n/server', () => ({ getT: async () => ({ lang: asked.lang, t: translator(asked.lang) }) }));

const { generateMetadata } = await import('./page');

const ID = 'AbCdEfGhIjKlMnOpQrStU0';
const post = (state: PostState = 'public', gone = false): PostItem => ({
  id: ID, state, name: 'Test Name', mark: 1, mine: state !== 'public', at: '2026-12-25T00:00:00.000Z',
  page: { kind: 'work', id: 'C-1', titleBn: 'পরীক্ষার সড়ক', titleEn: 'The test road', gone }, stageThen: null, planStaleThen: false, body: 'Test words',
  photos: [], likes: 0, liked: false, comments: 0, readAt: 0, strip: gone ? null : { kind: 'work', href: '/w/C-1', stage: 'completed', workType: 'road' },
});
const metadataOf = (answer: PostItem | 'hidden' | 'removed' | null) => {
  asked.post.mockResolvedValue(answer);
  return generateMetadata({ params: Promise.resolve({ postId: ID }) });
};
const NOT_KEPT = { index: false, follow: false };

describe.each(['bn', 'en'] as const)('the metadata of a post (%s)', (lang) => {
  beforeEach(() => void (asked.lang = lang));

  it('everybody’s: its own address, the name and the card of its page, no word of the member’s, kept by no search engine', async () => {
    const name = lang === 'bn' ? 'পরীক্ষার সড়ক' : 'The test road';
    const metadata = await metadataOf(post());
    expect(metadata.robots).toEqual(NOT_KEPT);
    expect(metadata.title).toBe(lang === 'bn' ? `পোস্ট: ${name}` : `Post: ${name}`);
    expect(metadata.openGraph).toMatchObject({ title: name, url: `/p/${ID}`, images: [{ url: lang === 'bn' ? '/api/card/work/C-1' : '/api/card/work/C-1?lang=en' }] });
    expect(JSON.stringify(metadata)).not.toMatch(/Test Name|Test words/);
  });

  it('for a page that has left the data: the title it kept, and no card', async () => {
    const metadata = await metadataOf(post('public', true));
    expect(metadata.robots).toEqual(NOT_KEPT);
    expect(metadata.openGraph).toMatchObject({ title: lang === 'bn' ? 'পরীক্ষার সড়ক' : 'The test road', images: [] });
    expect(JSON.stringify(metadata)).not.toContain('/api/card/');
  });

  // As its author reads it, and as everybody finds it: nothing but the words written here.
  it.each([
    ['waiting, its author asks', post('waiting')],
    ['hidden, its author asks', post('hidden')],
    ['hidden', 'hidden' as const],
    ['removed', 'removed' as const],
  ])('%s: a post, and nothing of it', async (_, answer) => {
    expect(await metadataOf(answer)).toEqual({ title: lang === 'bn' ? 'পোস্ট' : 'Post', robots: NOT_KEPT });
  });

  it('none there: the title of “not found”', async () => {
    expect(await metadataOf(null)).toEqual({ title: translator(lang)('common.notFound.title'), robots: NOT_KEPT });
  });
});
