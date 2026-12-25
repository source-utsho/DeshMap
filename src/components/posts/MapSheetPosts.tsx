// "Latest posts from people" in the map's sheet of a work and of a place (docs/specs/network-3-posts,
// C26): the latest three that the page itself lists, and the way there. The map gains nothing by
// posts: no pin, no layer, no count (PLAN §2 u).
//
// Server HTML and no more, as the first JavaScript of `/` is full (PLAN §2 q). So the card is the bare
// one: a post's menu and its heart are on the page, and there its words are whole. `data-heartless` says so
// to a like that looks for its heart after joining (member-action.tsx).

import 'server-only';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { buttonClass } from '@/components/ui/Button';
import type { Lang, Translator } from '@/lib/i18n';
import { postItems } from '@/lib/posts/items';
import { postsLive } from '@/lib/posts/live';
import { postsOfPage } from '@/lib/posts/read';
import type { PageRef, PostItem } from '@/lib/posts/types';
import { PostCard } from './PostCard';

/** How many posts a sheet shows (C26). */
const LATEST = 3;

interface Reader {
  lang: Lang;
  t: Translator;
}

/**
 * The latest posts of a page, for its sheet; null is the country's sheet, which has none. No posts
 * while they are off, and when they cannot be read: the sheet opens without them. They are the same
 * for every reader, so who reads is not asked.
 */
export async function latestPosts(page: PageRef | null, reader: Reader): Promise<PostItem[]> {
  if (!page || !postsLive()) return [];
  try {
    const list = await postsOfPage(page, { limit: LATEST });
    return await postItems(list?.posts ?? [], reader);
  } catch (error) {
    console.error(`latest posts of ${page.kind} ${page.id}`, error);
    return [];
  }
}

export interface MapSheetPostsProps extends Reader {
  /** Whose posts, and its own address. */
  page: PageRef & { href: string };
  /** At least one: a sheet without posts has no such section, nor its title. */
  posts: readonly PostItem[];
}

export function MapSheetPosts({ page, posts, lang, t }: MapSheetPostsProps) {
  return (
    <section aria-labelledby="sheet-posts-h" className="flex flex-col gap-3 border-t border-line pt-5" data-heartless data-testid="map-sheet-posts">
      <h2 id="sheet-posts-h" className="text-title font-semibold text-fg">
        {t('posts.sheet.title')}
      </h2>
      {/* The words of a post end after four lines here (`own-words` in a paragraph: PostCard's body). */}
      <ul className="flex flex-col gap-3 [&_p.own-words]:line-clamp-4">
        {posts.map((post) => (
          <li key={post.id}>
            <PostCard post={post} lang={lang} t={t} here={page} />
          </li>
        ))}
      </ul>
      <Link href={`${page.href}#posts`} className={buttonClass('outline', 'w-full')} data-testid="map-sheet-posts-all">
        {t('posts.sheet.all')}
        <ArrowRight aria-hidden className="size-5" />
      </Link>
    </section>
  );
}
