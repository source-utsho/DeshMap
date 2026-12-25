'use client';

// "Older" at the foot of a list of posts (docs/specs/network-3-posts, C18): it asks for the next 20
// and hands them to the list. A tap, never the scrolling itself: what stands under the posts must
// stay in reach. The page may be drawn again while an answer is on its way: the tap is not lost.

import { LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import type { End, Listed } from './list';

/** The list has to change under every one of them: more tries than anybody can delete or post meanwhile. */
const MAX_TRIES = 4;

export interface OlderPostsProps<T extends { id: string }> {
  /** Asks for the next part of the list. */
  ask: (cursor: string, signal: AbortSignal) => Promise<Listed<T>>;
  /** Where the older posts start. */
  end: End;
  /**
   * `follow`: the focus is still at the button, so it goes on to the first of the new posts. The answer is
   * false when the part does not fit under the list any more: then it is asked for from where that ends now.
   */
  onPart: (part: Listed<T>, from: End, follow: boolean) => boolean;
}

export function OlderPosts<T extends { id: string }>({ ask: askPart, end, onPart }: OlderPostsProps<T>) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  /** What the last try ended in. It stays while the next one runs: nothing moves under the finger. */
  const [problem, setProblem] = useState<{ how: 'offline' | 'failed'; nth: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const asking = useRef<AbortController | null>(null);
  useEffect(() => () => asking.current?.abort(), []);
  const now = useRef({ end, onPart });
  useEffect(() => {
    now.current = { end, onPart };
  });

  const ask = async () => {
    if (asking.current) return;
    const request = (asking.current = new AbortController());
    setBusy(true);
    try {
      for (let tries = 1; ; tries++) {
        const from = now.current.end;
        const part = await askPart(from.cursor, request.signal);
        const at = document.activeElement;
        if (now.current.onPart(part, from, at === document.body || !!box.current?.contains(at))) break;
        if (tries === MAX_TRIES) throw new Error('the list keeps changing');
      }
      setProblem(null);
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
