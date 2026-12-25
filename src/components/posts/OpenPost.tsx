'use client';

// A post at its own address (docs/specs/network-3-posts, C7, C23, C36): the whole card and, under it,
// its comments. To its author alone it says that the post waits or is hidden. Once they have deleted
// it, one line stands in its place with the way to the page it was for.

import { EyeOff, Hourglass } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { buttonClass } from '@/components/ui/Button';
import type { PostItem } from '@/lib/posts/types';
import { drawAnew, madeHere } from './list';
import { LivePost } from './LivePost';

export interface OpenPostProps {
  post: PostItem;
  /** The reader is signed in. */
  member: boolean;
  /** Under the post: its comments. They go when it goes. */
  children?: ReactNode;
}

export function OpenPost({ post, member, children }: OpenPostProps) {
  const { t } = useI18n();
  const router = useRouter();
  const line = useRef<HTMLHeadingElement>(null);
  const [gone, setGone] = useState<'deleted' | 'gone' | null>(null);

  useEffect(() => {
    if (gone) line.current?.focus();
  }, [gone]);
  // Back shows a page as it was drawn before: with a post on it that is deleted now, or without one that
  // was made since. It is asked for again on leaving here. Not sooner: a deleted post's address is "not
  // found", and a refresh that is on its way holds up the step back.
  const { id } = post;
  useEffect(() => {
    if (!gone && !madeHere(id)) return;
    const here = window.location.pathname;
    return () => {
      // Still here: in development React tries each effect twice.
      if (window.location.pathname !== here) drawAnew(router);
    };
  }, [gone, id, router]);

  if (gone) {
    return (
      <div className="flex flex-col items-start gap-4" data-testid="post-gone">
        <h1 ref={line} tabIndex={-1} className="text-title font-semibold text-fg">
          {t(gone === 'deleted' ? 'posts.delete.done' : 'posts.delete.gone')}
        </h1>
        {post.strip && (
          // In place of the address that is gone, so that Back does not lead to it.
          <Link href={`${post.strip.href}#posts`} replace className={buttonClass('soft', 'no-underline')}>
            {t('posts.address.toPage')}
          </Link>
        )}
      </div>
    );
  }

  const { state } = post;
  const everybodys = state === 'public';
  const Icon = state === 'waiting' ? Hourglass : EyeOff;
  return (
    // What only its author may read is not kept on the phone, which others may use (public/sw.js).
    <div className="flex flex-col gap-3" data-testid="open-post" data-dm-private={everybodys ? undefined : ''}>
      {!everybodys && (
        <p role="note" className="flex gap-2 rounded-card border border-line bg-surface-2 p-3 text-small text-fg" data-testid="post-state">
          <Icon aria-hidden className="mt-1 size-4 flex-none text-muted" />
          <span>
            {t(`posts.${state}`)} {t('posts.onlyYou')}
          </span>
        </p>
      )}
      <LivePost post={post} member={member} whole onGone={(_, how) => setGone(how)} />
      {children}
    </div>
  );
}
