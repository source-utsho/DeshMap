'use client';

// The posts of a page (docs/specs/network-3-posts, C18): the first 20 come with the page, drawn on
// the server; "Older" adds 20 at a time down to the newest 200 (C73). A post its member deletes goes
// at once, and the page is asked for again behind it: its counts, and the copy that Back shows.

import { Check } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import type { PageRef, PostItemList } from '@/lib/posts/types';
import { goOn, withOlder, without } from './list';
import { LivePost } from './LivePost';
import { OlderPosts } from './OlderPosts';

export interface PostListProps {
  page: PageRef;
  /** The newest posts, as the server has them at this drawing of the page. */
  first: PostItemList;
}

export function PostList({ page, first }: PostListProps) {
  const { t } = useI18n();
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  /** What gets the focus once it is drawn: a post by its id, or the section's title. */
  const focus = useRef<{ post: string } | 'title' | null>(null);
  const [shown, setShown] = useState(first);
  const [drawn, setDrawn] = useState(first);
  /** Deleted here. A page that was already on its way may still bring them. */
  const [gone, setGone] = useState<readonly string[]>([]);
  /** The line in the place of the last one that went, under the post `after` (null: at the top). */
  const [line, setLine] = useState<{ how: 'done' | 'gone'; after: string | null } | null>(null);

  // The page was drawn again (a new post, a deleted one). Taken in while rendering, as React
  // recommends for state that follows a prop (WorkList does the same).
  if (drawn !== first) {
    setDrawn(first);
    const posts = first.posts.filter((p) => !gone.includes(p.id));
    setShown(goOn(shown, { ...first, posts }));
    // Something new stands here now: what was said of an older act goes.
    if (posts[0] && !shown.posts.some((p) => p.id === posts[0]!.id)) setLine(null);
  }

  useEffect(() => {
    const to = focus.current;
    focus.current = null;
    const el = to === 'title' ? box.current?.closest('section')?.querySelector<HTMLElement>('h2') : to && box.current?.querySelector<HTMLElement>(`[data-post="${to.post}"]`);
    if (!el) return;
    el.tabIndex = -1;
    // A post stands where the finger was already; the title may be out of sight.
    el.focus({ preventScroll: to !== 'title' });
  }, [shown]);

  const onGone = (id: string, how: 'deleted' | 'gone') => {
    const left = without(shown, id);
    focus.current = left.after ? { post: left.after.id } : 'title';
    setShown(left.shown);
    setGone([...gone, id]);
    setLine({ how: how === 'deleted' ? 'done' : 'gone', after: left.before?.id ?? null });
    router.refresh();
  };

  const onPart = (part: PostItemList, follow: boolean) => {
    const next = withOlder(shown, { ...part, posts: part.posts.filter((p) => !gone.includes(p.id)) });
    const to = next.posts[shown.posts.length] ?? next.posts.at(-1);
    if (follow && to) focus.current = { post: to.id };
    setShown(next);
  };

  const said = line && t(`posts.delete.${line.how}`);
  // Seen where the post was; a screen reader hears it from the status line below.
  const place = said && (
    <li aria-hidden className="flex items-center gap-2 rounded-card border border-dashed border-line px-4 py-3 text-small text-muted" data-testid="post-gone-line">
      {line.how === 'done' && <Check className="size-4 flex-none text-accent" />}
      {said}
    </li>
  );
  return (
    <div ref={box} className="flex flex-col gap-3" data-testid="post-list">
      {/* The key makes it a new line after a second post, so it is said again. */}
      <p role="status" className="sr-only">
        {said && <span key={gone.length}>{said}</span>}
      </p>
      {(shown.posts.length > 0 || place) && (
        <ul className="flex flex-col gap-3">
          {line?.after === null && place}
          {shown.posts.map((post) => (
            <Fragment key={post.id}>
              <li>
                <LivePost post={post} here={page} onGone={onGone} />
              </li>
              {line?.after === post.id && place}
            </Fragment>
          ))}
        </ul>
      )}
      {shown.posts.length === 0 && !shown.next && (
        <p className="rounded-card border border-dashed border-line px-4 py-5 text-center text-body text-fg" data-testid="posts-none">
          {t('posts.none')}
        </p>
      )}
      {shown.next && <OlderPosts key={shown.next} page={page} cursor={shown.next} onPart={onPart} />}
      {shown.ended && (
        <p className="text-center text-small text-muted" data-testid="posts-ended">
          {t('posts.ended', { n: shown.posts.length })}
        </p>
      )}
    </div>
  );
}
