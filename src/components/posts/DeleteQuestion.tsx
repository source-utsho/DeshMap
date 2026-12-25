'use client';

// "Delete" asked a second time, in the card of what is to go (docs/specs/network-3-posts, C7): of a comment
// under its post, and on "My page" also of a removed post, whose card has no menu (PostMenu asks it there).

import { LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button, buttonClass } from '@/components/ui/Button';
import { stillIn } from './list';

export interface DeleteQuestionProps {
  what: 'post' | 'comment';
  /** Does it, and says why it did not go through. `stillHere`: whether the focus is still at the question. */
  onDelete: (stillHere: () => boolean) => Promise<{ line: string; signedOut: boolean } | null>;
  onKeep: () => void;
}

export function DeleteQuestion({ what, onDelete, onKeep }: DeleteQuestionProps) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ line: string; signedOut: boolean } | null>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useEffect(() => keep.current?.focus({ preventScroll: true }), []);
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => {
    group.current?.scrollIntoView({ block: 'nearest' });
  }, [problem]);

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const said = await onDelete(() => stillIn(group.current));
    if (!said) return;
    setProblem(said);
    setBusy(false);
  };

  return (
    <div ref={group} role="group" aria-labelledby={titleId} className="mt-3 scroll-my-3 border-t border-line pt-3" data-testid={`${what}-delete-question`}>
      <h4 id={titleId} className="text-body font-semibold text-fg">
        {t(what === 'post' ? 'posts.delete.title' : 'posts.comment.delete.title')}
      </h4>
      <p className="mt-1 text-small text-muted">{t(what === 'post' ? 'posts.delete.what' : 'posts.comment.delete.what')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button ref={keep} onClick={() => busy || onKeep()} aria-disabled={busy || undefined} data-testid={`${what}-delete-keep`}>
          {t('posts.delete.keep')}
        </Button>
        <Button
          variant="outline"
          className="border-st-overdue! text-st-overdue!"
          icon={busy ? <LoaderCircle aria-hidden className="dm-spinner size-5" /> : undefined}
          onClick={() => void remove()}
          aria-disabled={busy || undefined}
          data-testid={`${what}-delete-yes`}
        >
          {t('posts.delete.yes')}
        </Button>
      </div>
      <div role="alert" className="text-small text-fg empty:absolute" data-testid={`${what}-delete-problem`}>
        {problem && <p className="mt-3">{problem.line}</p>}
        {problem?.signedOut && (
          <Link href="/me" className={buttonClass('soft', 'mt-2 no-underline')}>
            {t('posts.delete.signIn')}
          </Link>
        )}
      </div>
    </div>
  );
}
