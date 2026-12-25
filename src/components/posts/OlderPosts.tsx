'use client';

// "Older" at the foot of a list of posts (docs/specs/network-3-posts, C18): it asks for the next 20
// and hands them to PostList. A tap, never the scrolling itself: what stands under the posts must
// stay in reach. PostList gives it the cursor as its key, so an answer for a list that has started
// again is dropped with it.

import { LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import type { PageRef, PostItemList } from '@/lib/posts/types';

export interface OlderPostsProps {
  page: PageRef;
  /** Where the older posts start: `next` of the part before. */
  cursor: string;
  /** `follow`: the focus is still at the button, so it goes on to the first of the new posts. */
  onPart: (part: PostItemList, follow: boolean) => void;
}

export function OlderPosts({ page, cursor, onPart }: OlderPostsProps) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  /** What the last try ended in. It stays while the next one runs: nothing moves under the finger. */
  const [problem, setProblem] = useState<{ how: 'offline' | 'failed'; nth: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const asking = useRef<AbortController | null>(null);
  useEffect(() => () => asking.current?.abort(), []);

  const ask = async () => {
    if (asking.current) return;
    const request = (asking.current = new AbortController());
    setBusy(true);
    try {
      const response = await fetch(`/api/posts/page?${new URLSearchParams({ kind: page.kind, id: page.id, cursor })}`, { signal: request.signal, credentials: 'same-origin' });
      if (!response.ok) throw new Error(`posts ${response.status}`);
      const part = (await response.json()) as PostItemList;
      const at = document.activeElement;
      onPart(part, at === document.body || !!box.current?.contains(at));
    } catch (error) {
      if (request.signal.aborted) return;
      // fetch() rejects with a TypeError only when no answer came.
      const how = error instanceof TypeError ? 'offline' : 'failed';
      setProblem((last) => ({ how, nth: (last?.nth ?? 0) + 1 }));
    } finally {
      asking.current = null;
      setBusy(false);
    }
  };

  return (
    <div ref={box} className="flex flex-col items-center gap-2" data-testid="posts-older">
      <p role="alert" className="text-center text-small text-balance text-fg empty:absolute" data-testid="posts-older-problem">
        {/* The key makes it a new line each time, so it is said again. */}
        {problem && <span key={problem.nth}>{t(`posts.older.${problem.how}`)}</span>}
      </p>
      {/* One button through all of it (aria-disabled, not disabled), so the focus is never dropped. */}
      <Button
        variant={problem ? 'outline' : 'soft'}
        aria-disabled={busy || undefined}
        icon={busy ? <LoaderCircle aria-hidden className="dm-spinner size-5" /> : undefined}
        onClick={() => void ask()}
        data-testid="posts-older-button"
      >
        {problem ? t('common.action.retry') : t('posts.older')}
      </Button>
      <p role="status" className="sr-only">
        {busy && t('posts.older.loading')}
      </p>
    </div>
  );
}
