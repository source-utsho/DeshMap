'use client';

// The box a member writes a comment in (docs/specs/network-3-posts, C31): code of its own, with its own
// words, fetched on pointer-down. Nothing typed is changed, cut or lost: past 300 letters the count
// says by how many, and after a try that failed the words are still here. The name it will stand under
// has to be here before it can be sent (./reader.ts).

import { Eye, LoaderCircle } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { I18nProvider, useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { Skeleton } from '@/components/ui/Skeleton';
import { cleanText, letterCount } from '@/lib/contrib/rules';
import { formatCount } from '@/lib/format';
import type { Lang } from '@/lib/i18n/lang';
import { compose as composeBn } from '@/lib/i18n/messages/bn/compose';
import { compose as composeEn } from '@/lib/i18n/messages/en/compose';
import { checkCommentText, MAX_COMMENT_LETTERS } from '@/lib/posts/text';
import { actLine, newKey, sendComment, type ActProblem, type SentComment } from './acts';
import { useReader } from './reader';

export interface CommentBoxProps {
  /** Always true while it is shown: partOr's stand-in tries again while it is. */
  open: boolean;
  postId: string;
  lang: Lang;
  /** The reader is signed in, as far as the page knows. */
  member: boolean;
  /** The way back in, for somebody signed out while the box stood open: the Join sheet, over the words that are still here. */
  onSignIn: () => void;
  /** They have asked for it, or have signed in, and the page is on its way. */
  waits: boolean;
  onClose: () => void;
  onSent: (sent: SentComment) => void;
}

export function CommentBox(props: CommentBoxProps) {
  return (
    <I18nProvider lang={props.lang} messages={{ compose: props.lang === 'bn' ? composeBn : composeEn }}>
      <Box {...props} />
    </I18nProvider>
  );
}

function Box({ postId, lang, member, onSignIn, waits, onSent }: CommentBoxProps) {
  const { t } = useI18n();
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [words, setWords] = useState('');
  const [problem, setProblem] = useState<ActProblem | null>(null);
  const { reader, look } = useReader(() => setProblem((p) => (p?.key === 'signedOut' ? null : p)), member);
  const [busy, setBusy] = useState(false);
  /** The last try whose comment is not known to be there: the same words go under the same key. */
  const tried = useRef<{ words: string; key: string } | null>(null);

  useEffect(() => field.current?.focus(), []);

  const signedOut = reader.at === 'signedOut' || problem?.key === 'signedOut';
  const nameless = !signedOut && reader.at === 'failed';
  /** Back in, the reader goes on where they were: the words are still here. */
  const wasOut = useRef(false);
  useEffect(() => {
    if (wasOut.current && !signedOut) field.current?.focus();
    wasOut.current = signedOut;
  }, [signedOut]);

  const check = checkCommentText(words);
  const letters = letterCount(cleanText(words));
  const tooLong = !check.ok && check.reason === 'too_long';
  const over = letters - MAX_COMMENT_LETTERS;
  const waitsHere = !nameless && (!check.ok || reader.at !== 'known');

  const askAgain = async () => {
    if (busy) return;
    setBusy(true);
    await look();
    setBusy(false);
  };
  const send = async () => {
    if (busy || !check.ok || reader.at !== 'known') return field.current?.focus();
    if (tried.current?.words !== check.text) tried.current = { words: check.text, key: newKey() };
    setBusy(true);
    setProblem(null);
    const answer = await sendComment(postId, { key: tried.current.key, body: check.text }, reader.member, lang);
    // Their name stands here before anything can go out under it.
    if ('key' in answer && answer.key === 'another') await look();
    setBusy(false);
    if ('key' in answer) return setProblem(answer);
    onSent(answer);
  };

  return (
    <div className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4" data-testid="comment-box">
      {/* The count stands above the field: below it, the phone's keyboard would hide it. */}
      <div className="flex items-end justify-between gap-3 text-small">
        <label htmlFor={`${id}-words`} className="font-semibold text-fg">
          {t('compose.comment.words')}
        </label>
        <span id={`${id}-count`} className={cn('num flex-none', tooLong ? 'font-semibold text-st-overdue' : 'text-muted')} data-testid="comment-count">
          {formatCount(letters, lang)}/{formatCount(MAX_COMMENT_LETTERS, lang)}
        </span>
      </div>
      <textarea
        ref={field}
        id={`${id}-words`}
        value={words}
        readOnly={busy}
        onChange={(event) => {
          setWords(event.target.value);
          setProblem((p) => (p?.key === 'offline' || p?.key === 'network' || p?.key === 'failed' ? null : p));
        }}
        rows={3}
        aria-invalid={tooLong || undefined}
        aria-describedby={`${id}-count ${id}-who`}
        className={cn(
          'field-sizing-content block max-h-72 min-h-24 w-full resize-none rounded-2xl border bg-bg px-4 py-3 text-body text-fg focus:outline-2 focus:-outline-offset-1',
          tooLong ? 'border-st-overdue focus:outline-st-overdue' : 'border-line focus:outline-accent',
        )}
        data-testid="comment-words"
      />
      <p id={`${id}-who`} className="flex min-h-6 gap-2 text-small text-fg" data-testid="comment-who">
        <Eye aria-hidden className="mt-1 size-4 flex-none text-muted" />
        {reader.at === 'asked' ? (
          <Skeleton className="mt-1 h-4 w-10/12" />
        ) : (
          <span className="own-words min-w-0">
            {!signedOut && reader.at === 'known' ? t('compose.comment.everybody', { name: reader.name }) : t('compose.comment.everybody.nameless')}
          </span>
        )}
      </p>
      <div role="alert" className="text-small text-fg empty:absolute" data-testid="comment-problem">
        {signedOut
          ? t('compose.comment.signedOut')
          : nameless
            ? t('compose.sheet.nameless')
            : problem
              ? actLine(problem, t)
              : tooLong && (over > 0 ? t('compose.comment.over', { n: over }) : t('compose.comment.heavy'))}
      </div>
      {signedOut ? (
        <Button
          onClick={() => waits || onSignIn()}
          aria-disabled={waits || undefined}
          icon={waits ? <LoaderCircle aria-hidden className="dm-spinner size-5" /> : undefined}
          data-testid="comment-sign-in"
        >
          {t('compose.comment.signIn')}
        </Button>
      ) : (
        <Button
          onClick={() => void (nameless ? askAgain() : send())}
          aria-disabled={busy || waitsHere || undefined}
          className={cn(waitsHere && 'opacity-60')}
          icon={busy ? <LoaderCircle aria-hidden className="dm-spinner size-5" /> : undefined}
          data-testid="comment-send"
        >
          {t(nameless ? 'common.action.retry' : busy ? 'compose.comment.sending' : 'compose.comment.send')}
        </Button>
      )}
    </div>
  );
}
