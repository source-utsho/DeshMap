// A post where LivePost's code does not run: in the server's copy of the feed, and in the feed itself until
// that code is there (LivePostLazy.tsx). It says what LivePost says, and each thing stands where it does
// there, so nothing moves when the one takes the place of the other. The box of the menu is empty, and the
// heart is a picture. No hook: the server draws it too.

import { Heart } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/components/ui/cn';
import { postPath } from '@/lib/posts/paths';
import { CommentsWords, PostCard, type PostCardProps } from './PostCard';

export function PlainPost({ post, lang, t, note }: Pick<PostCardProps, 'post' | 'lang' | 't' | 'note'>) {
  const { liked, likes } = post;
  return (
    <PostCard
      post={post}
      lang={lang}
      t={t}
      note={note}
      actions={
        <>
          {/* How many likes there are is said to everybody. "Like" alone is a thing to press: for the eye only, and not where no script will come. */}
          <span aria-hidden={likes === 0 || undefined} data-needs-script={likes === 0 ? '' : undefined} className={cn('-ml-2 inline-flex min-h-11 min-w-11 items-center gap-1.5 px-2', liked && 'font-medium text-accent')}>
            <Heart aria-hidden className={cn('size-5 flex-none', liked && 'fill-current')} />
            {likes > 0 ? <span data-testid="post-likes">{t('posts.likes', { n: likes })}</span> : t('posts.like')}
          </span>
          <Link href={postPath(post.id)} prefetch={false} className="inline-flex min-h-11 min-w-11 items-center gap-1.5 text-muted no-underline hover:text-fg" data-testid="post-comments">
            <CommentsWords n={post.comments} none={t('posts.comments.open')} t={t} />
          </Link>
        </>
      }
    />
  );
}
