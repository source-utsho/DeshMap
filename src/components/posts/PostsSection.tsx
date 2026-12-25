// "Posts" on the work, place, office and firm pages (docs/specs/network-3-posts, C18 to C20): the
// title with how many there are, the line that posts are people's own words, and the posts, newest
// first. A visitor reads all of it. The page asks for them (pagePosts) and puts this before any list
// that grows by itself, whose end nobody reaches.

import { ClientMessages } from '@/components/providers/ClientMessages';
import { cn } from '@/components/ui/cn';
import { formatCount } from '@/lib/format';
import { getT } from '@/lib/i18n/server';
import type { PagePosts } from '@/lib/posts/items';
import { PostButton } from './PostButton';
import { PostList } from './PostList';

export interface PostsSectionProps {
  posts: PagePosts;
  /** The page's name as its header gives it: with it "Post" stands beside the title. A work's page has "Post" right above, in ContributeEntry. */
  name?: string;
  className?: string;
}

/** The section's anchor: the page's own links lead to it. */
export const POSTS_ID = 'posts';

export async function PostsSection({ posts, name, className }: PostsSectionProps) {
  const { lang, t } = await getT();
  return (
    <section id={POSTS_ID} aria-labelledby="posts-h" className={cn('flex scroll-mt-20 flex-col gap-4', className)} data-testid="posts-section">
      <header className="flex flex-col gap-1">
        <div className="flex items-center gap-3">
          <h2 id="posts-h" className="flex min-w-0 flex-1 items-baseline gap-x-2 text-title font-semibold text-fg">
            {t('posts.title')}
            {posts.count > 0 && (
              <span className="num text-small font-normal text-muted" data-testid="posts-count">
                {formatCount(posts.count, lang)}
              </span>
            )}
          </h2>
          {name && (
            <PostButton page={{ ...posts.page, name }} member={posts.viewer !== null} label={t('compose.post.button')} lead={t('compose.lead.post')} className="flex-none" />
          )}
        </div>
        <p className="text-small text-muted" data-testid="posts-intro">
          {t('posts.intro')}
        </p>
      </header>
      <ClientMessages namespaces={['posts']}>
        {/* Who reads decides which posts can be deleted, and the language the words of each strip: when one of them changes, the list starts again. */}
        <PostList key={`${posts.viewer ? 'member' : 'visitor'} ${lang}`} page={posts.page} first={posts.first} />
      </ClientMessages>
    </section>
  );
}

/** The first link of a page's "On this page". */
export async function postsLink(posts: PagePosts): Promise<{ id: string; label: string }> {
  const { t } = await getT();
  return { id: POSTS_ID, label: posts.count > 0 ? t('posts.nav', { n: posts.count }) : t('posts.title') };
}
