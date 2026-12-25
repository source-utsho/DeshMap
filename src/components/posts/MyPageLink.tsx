// The way to "My page" for a signed-in member, on every screen (docs/specs/network-3-posts, C27): the bar of
// a page, the map's sheet, the head of the feed. While there is something the member has not seen it
// carries a mark, and says so in words. No hook in here: on the map it is server HTML, and the feed
// draws it in code of its own, so the map's first JavaScript does not grow (PLAN §2 q).

import { CircleUserRound } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/components/ui/cn';
import type { Translator } from '@/lib/i18n';

export interface MyPageLinkProps {
  /** Knows the words of the namespace `posts`. */
  t: Translator;
  /** There is something they have not seen (myPage() of src/lib/posts/notices.ts). */
  news: boolean;
  /** Its name stands beside the sign, where there is room. */
  words?: boolean;
  className?: string;
}

export function MyPageLink({ t, news, words = false, className }: MyPageLinkProps) {
  const name = news ? `${t('posts.me')}: ${t('posts.me.news')}` : t('posts.me');
  return (
    // Not fetched ahead: every page has this link, and few of its readers follow it.
    <Link
      href="/me"
      prefetch={false}
      aria-label={words ? undefined : name}
      title={words ? undefined : name}
      className={cn('pressable tap inline-flex flex-none items-center rounded-full no-underline hover:bg-surface-2', words ? 'gap-2 text-small text-muted hover:text-fg' : 'size-11 justify-center text-fg', className)}
      data-testid="my-page-link"
    >
      <span aria-hidden className="relative">
        <CircleUserRound className="size-5" />
        {news && <span className="absolute -top-1 -right-1 size-3 rounded-full bg-accent ring-2 ring-bg" data-testid="my-page-mark" />}
      </span>
      {words && (
        <span>
          {t('posts.me')}
          {news && <span className="font-semibold text-accent">: {t('posts.me.news')}</span>}
        </span>
      )}
    </Link>
  );
}
