'use client';

// A post on a screen where scripts run: PostCard with its two slots filled, the menu, and the heart with
// the way to the comments.
// Every such screen draws its posts with this one, so what a post can do is the same everywhere.

import { Ellipsis, LoaderCircle } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useId, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { partOr } from '@/components/ui/lazy-part';
import { postPath } from '@/lib/posts/paths';
import type { PageRef, PostItem } from '@/lib/posts/types';
import { usePictures } from './blur-photo';
import { LikeButton } from './LikeButton';
import { useCounts } from './list';
import { CommentsWords, PostCard } from './PostCard';

// The menu is code of its own: most readers of a page open none. Fetched when a finger comes down.
const loadMenu = () => import('./PostMenu').then((m) => m.PostMenu);
const PostMenu = dynamic(partOr(loadMenu), {
  ssr: false,
  loading: () => (
    <span className="absolute top-full right-0 z-10 flex size-14 items-center justify-center rounded-card border border-line bg-surface shadow-float">
      <LoaderCircle aria-hidden className="dm-spinner size-5 text-muted" />
    </span>
  ),
});

export interface LivePostProps {
  post: PostItem;
  /** The reader is signed in, says the server. */
  member: boolean;
  /** The page it is drawn on, if it is one of the four. */
  here?: PageRef;
  /** It stands at its own address, whole. */
  whole?: boolean;
  /** Under the name of its page: "You follow" in the feed. */
  note?: ReactNode;
  /** Its author has deleted it (or it was gone already): take it off the screen, say so, and give the focus a place. */
  onGone: (id: string, how: 'deleted' | 'gone') => void;
}

export function LivePost({ post: given, member, here, whole, note, onGone }: LivePostProps) {
  const { lang, t } = useI18n();
  const post = usePictures(given);
  const { comments } = useCounts(post);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };
  return (
    <PostCard
      post={post}
      lang={lang}
      t={t}
      here={here}
      whole={whole}
      note={note}
      menu={
        <>
          <button
            ref={button}
            type="button"
            aria-label={t('posts.menu')}
            aria-expanded={open}
            aria-controls={open ? menuId : undefined}
            onPointerDown={() => void loadMenu().catch(() => {})}
            onClick={() => (open ? close() : setOpen(true))}
            className="pressable tap inline-flex items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-fg"
            data-testid="post-menu-button"
          >
            <Ellipsis aria-hidden className="size-5" />
          </button>
          {open && <PostMenu open id={menuId} post={post} opener={button} onClose={close} onGone={onGone} />}
        </>
      }
      // A post that waits or is hidden, as its author reads it, takes no like and no comment: PostCard's plain counts stand there.
      actions={
        post.state === 'public' && (
          <>
            <LikeButton post={post} member={member} />
            {whole ? (
              <span className="inline-flex items-center gap-1.5" data-testid="post-comments">
                <CommentsWords n={comments} none={t('posts.comments.none')} t={t} />
              </span>
            ) : (
              // To the post's address, where the comments are.
              <Link href={postPath(post.id)} prefetch={false} className="inline-flex min-h-11 min-w-11 items-center gap-1.5 text-muted no-underline hover:text-fg" data-testid="post-comments">
                <CommentsWords n={comments} none={t('posts.comments.open')} t={t} />
              </Link>
            )}
          </>
        )
      }
    />
  );
}
