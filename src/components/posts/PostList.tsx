'use client';

// The posts of a page (docs/specs/network-3-posts, C18): the first 20 come with the page, drawn on
// the server; "Older" adds 20 at a time down to the newest 200 (C73). A post its member deletes goes
// at once, and the page is asked for again behind it: its counts, and the copy that Back shows.
// However often the page is drawn again, the older posts that were loaded stay where the reader is,
// and are read again behind them. So they do when a visitor signs in far down: what they tapped there
// goes on at the same post.

import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import type { PageRef, PostItemList } from '@/lib/posts/types';
import { GoneLine } from './GoneLine';
import { beside, deletedHere, drawAnew, drawnWith, endOf, goOn, keepList, keptList, readAgain, useMade, withOlder, type End } from './list';
import { LivePost } from './LivePost';
import { OlderPosts } from './OlderPosts';

export interface PostListProps {
  page: PageRef;
  /** The newest posts, as the server has them at this drawing of the page. */
  first: PostItemList;
  /** The reader is signed in. */
  member: boolean;
}

export function PostList({ page, first, member }: PostListProps) {
  const { t } = useI18n();
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  /** What gets the focus once it is drawn: a post by its id, or the section's title. */
  const focus = useRef<string | 'title' | null>(null);
  // Nothing is kept while a page is loaded anew, so the server's drawing and the first one here are the same.
  const [shown, setShown] = useState(() => goOn(keptList(page, member) ?? first, first));
  const [drawn, setDrawn] = useState(first);
  /** Deleted in this tab. An answer that was already on its way may still bring them, and so does Back. */
  const [gone, setGone] = useState(deletedHere);
  /** The line in the place of the last one that went, under the post `after` (null: at the top). */
  const [line, setLine] = useState<{ how: 'done' | 'gone'; after: string | null } | null>(null);
  const posts = shown.posts.filter((p) => !gone.includes(p.id));

  // The page was drawn again (a new post, a deleted one). Taken in while rendering, as React
  // recommends for state that follows a prop (WorkList does the same).
  if (drawn !== first) {
    setDrawn(first);
    setShown(goOn(shown, first));
    // The reader has posted something new: what was said of their older act goes.
    const top = first.posts[0];
    if (top?.mine && !shown.posts.some((p) => p.id === top.id)) setLine(null);
  }

  /** What is on screen, for an answer that comes after more has changed. */
  const now = useRef({ shown, posts });
  useEffect(() => {
    now.current = { shown, posts };
  });

  // The page is older than what this tab knows: a post was made here since, or all that it shows were deleted.
  const missing = useMade(page);
  const old = missing || first.posts.some((p) => gone.includes(p.id));
  const wasOld = useRef(old);
  // So Back can bring it, as it was drawn before.
  useEffect(() => {
    if (wasOld.current) drawAnew(router);
  }, [router]);
  useEffect(() => drawnWith(first.posts), [first]);

  const { kind, id } = page;
  useEffect(() => keepList({ kind, id }, member, shown), [kind, id, member, shown]);
  // Under a page that was just drawn, the older posts are as they were: read again, without a word.
  useEffect(() => {
    const many = now.current.shown.posts.length;
    if (many <= first.posts.length) return;
    const request = new AbortController();
    readAgain({ kind, id }, first, many, request.signal).then(
      (list) => request.signal.aborted || setShown((shown) => goOn(shown, list)),
      () => {}, // no answer: they stay as they are
    );
    return () => request.abort();
  }, [kind, id, first]);

  useEffect(() => {
    const to = focus.current;
    focus.current = null;
    const el = to === 'title' ? box.current?.closest('section')?.querySelector<HTMLElement>('h2') : to && box.current?.querySelector<HTMLElement>(`[data-post="${to}"]`);
    if (!el) return;
    el.tabIndex = -1;
    // A post stands where the finger was already; the title may be out of sight.
    el.focus({ preventScroll: to !== 'title' });
  }, [shown, gone]);

  const onGone = (id: string, how: 'deleted' | 'gone') => {
    const { before, after } = beside(now.current.posts, id);
    focus.current = after ?? before ?? 'title';
    setGone((ids) => [...ids, id]);
    setLine({ how: how === 'deleted' ? 'done' : 'gone', after: before });
    router.refresh();
  };

  const onPart = (part: PostItemList, from: End, follow: boolean): boolean => {
    const list = withOlder(now.current.shown, part, from);
    if (!list) return false;
    if (follow) {
      const fresh = list.posts.slice(now.current.shown.posts.length).find((p) => !gone.includes(p.id));
      focus.current = (fresh ?? now.current.posts.at(-1))?.id ?? 'title';
    }
    setShown((shown) => withOlder(shown, part, from) ?? shown);
    return true;
  };

  const end = endOf(shown);
  const said = line && t(`posts.delete.${line.how}`);
  // Seen where the post was; a screen reader hears it from the status line below.
  const place = said && <GoneLine how={line.how} words={said} />;
  return (
    <div ref={box} className="flex flex-col gap-3" data-testid="post-list">
      {/* The key makes it a new line after a second post, so it is said again. */}
      <p role="status" className="sr-only">
        {said && <span key={gone.length}>{said}</span>}
      </p>
      {(posts.length > 0 || place) && (
        <ul className="flex flex-col gap-3">
          {line?.after === null && place}
          {posts.map((post) => (
            <Fragment key={post.id}>
              <li>
                <LivePost post={post} member={member} here={page} onGone={onGone} />
              </li>
              {line?.after === post.id && place}
            </Fragment>
          ))}
        </ul>
      )}
      {posts.length === 0 && !end && !old && (
        <p className="rounded-card border border-dashed border-line px-4 py-5 text-center text-body text-fg" data-testid="posts-none">
          {t('posts.none')}
        </p>
      )}
      {end && <OlderPosts page={page} end={end} onPart={onPart} />}
      {shown.ended && (
        <p className="text-center text-small text-balance text-muted" data-testid="posts-ended">
          {t('posts.ended', { n: posts.length })}
        </p>
      )}
    </div>
  );
}
