'use client';

// The heart under a post (docs/specs/network-3-posts, C1, C32): one for each member, taken back by the
// same tap. It answers at once and goes back, with a line, when the server refuses. A visitor joins
// first, and then has given their like: joining never takes one back. Who else has liked is nowhere here.

import { Heart, LoaderCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { cn } from '@/components/ui/cn';
import type { PostItem } from '@/lib/posts/types';
import { actLine, sendLike, type ActProblem } from './acts';
import { countsOf, keepCounts, useCounts } from './list';
import { useMemberAction } from './member-action';

export interface LikeButtonProps {
  post: PostItem;
  /** The reader is signed in, says the server. */
  member: boolean;
}

export function LikeButton({ post, member }: LikeButtonProps) {
  const { lang, t } = useI18n();
  const router = useRouter();
  const { liked, likes } = useCounts(post);
  /** What the reader has tapped, until the server has said something of it. */
  const [wish, setWish] = useState<boolean | null>(null);
  const [problem, setProblem] = useState<ActProblem | null>(null);
  const [was, setWas] = useState(member);
  if (was !== member) {
    setWas(member);
    if (member) setProblem(null); // signed in, perhaps elsewhere on the page: "You are signed out" is over
  }
  /** The same, for the one request that runs; null: none does. */
  const wanted = useRef<boolean | null>(null);

  const { opener, busy, reach, tap, signIn, joinSheet } = useMemberAction({
    member,
    intent: `like.${post.id}`,
    lead: t('posts.like.lead'),
    run: () => void want(true),
  });

  async function want(on: boolean): Promise<void> {
    setProblem(null);
    setWish(on);
    const runs = wanted.current !== null;
    wanted.current = on;
    if (runs) return; // it looks again when its answer is there
    let is = liked;
    let said: ActProblem | null = null;
    while (!said && wanted.current !== is) {
      const answer = await sendLike(post.id, wanted.current, lang);
      if ('key' in answer) said = answer;
      else {
        is = answer.liked;
        keepCounts(post.id, { ...countsOf(post), ...answer });
      }
    }
    const last = wanted.current;
    wanted.current = null;
    setWish(null);
    setProblem(said);
    if (said?.key !== 'signedOut') return;
    if (last) signIn(); // the page comes back for a visitor, the Join sheet opens, and the like is given
    else router.refresh(); // signing in, perhaps as somebody else, is no way to take a like back
  }

  const on = wish ?? liked;
  const n = likes + Number(on) - Number(liked);
  const count = n > 0 && t('posts.likes', { n });
  return (
    <>
      <button
        ref={opener}
        type="button"
        aria-pressed={on}
        aria-label={count ? `${t('posts.like.do')}, ${count}` : t('posts.like.do')}
        aria-busy={busy || undefined}
        onPointerDown={reach}
        onClick={(event) => {
          if (event.detail > 1 || busy) return; // the second tap of a double tap is no change of mind
          if (member) return void want(!on);
          setProblem(null);
          tap();
        }}
        className={cn('pressable -ml-2 inline-flex min-h-11 min-w-11 items-center gap-1.5 rounded-full px-2', on ? 'font-medium text-accent' : 'text-muted hover:text-fg')}
        data-testid="post-like"
      >
        {busy ? <LoaderCircle aria-hidden className="dm-spinner size-5 flex-none" /> : <Heart aria-hidden className={cn('size-5 flex-none', on && 'fill-current')} />}
        {count ? <span data-testid="post-likes">{count}</span> : t('posts.like')}
      </button>
      {joinSheet}
      {/* Under the whole row, wherever it stands in it. Always there, or a screen reader may miss its first words; empty, it takes no room. */}
      <p role="alert" className="order-last basis-full text-small text-fg not-empty:pb-2 empty:absolute" data-testid="post-like-problem">
        {problem && actLine(problem, t)}
      </p>
    </>
  );
}
