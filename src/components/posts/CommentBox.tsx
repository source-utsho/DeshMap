'use client';

// The box a member writes a comment in (docs/specs/network-3-posts, C31): code of its own, with its own
// words, fetched on pointer-down. Nothing typed is changed, cut or lost: past 300 letters the count
// says by how many, and after a try that failed the words are still here. The name it will stand under
// is asked for as the box opens, because no page holds it (./my-name.ts); so somebody who has been
// signed out meanwhile learns it before writing, not after.

import { Eye, LoaderCircle } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { I18nProvider, useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { cleanText, letterCount } from '@/lib/contrib/rules';
import { formatCount } from '@/lib/format';
import type { Lang } from '@/lib/i18n/lang';
import { compose as composeBn } from '@/lib/i18n/messages/bn/compose';
import { compose as composeEn } from '@/lib/i18n/messages/en/compose';
import { checkCommentText, MAX_COMMENT_LETTERS } from '@/lib/posts/text';
import { actLine, newKey, sendComment, type ActProblem, type SentComment } from './acts';
import { takeName } from './my-name';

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

/** Under which name: being asked, known, not to be had, or nobody's any more. */
type Reader = { at: 'asked' | 'failed' | 'signedOut' } | { at: 'known'; name: string };

async function readName(): Promise<Reader> {
  try {
    const answer = await takeName();
    if (answer.status === 401) return { at: 'signedOut' };
    const said = answer.ok ? ((await answer.json()) as { displayName?: unknown } | null) : null;
    return typeof said?.displayName === 'string' ? { at: 'known', name: said.displayName } : { at: 'failed' };
  } catch {
    return { at: 'failed' };
  }
}

function Box({ postId, lang, member, onSignIn, waits, onSent }: CommentBoxProps) {
  const { t } = useI18n();
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [words, setWords] = useState('');
  const [reader, setReader] = useState<Reader>({ at: 'asked' });
  const [problem, setProblem] = useState<ActProblem | null>(null);
  const [busy, setBusy] = useState(false);
  /** The last try whose comment is not known to be there: the same words go under the same key. */
  const tried = useRef<{ words: string; key: string } | null>(null);

  useEffect(() => field.current?.focus(), []);
  // Asked as it opens; again when the page is drawn for a visitor or a member; and when the reader comes
  // back to this tab: in another one somebody may have signed out, or in, and the words would go under
  // a name that does not stand here. Without an answer what was known stays.
  useEffect(() => {
    let live = true;
    const ask = async (first: boolean) => {
      const who = await readName();
      if (!live || (!first && who.at === 'failed')) return;
      setReader(who);
      if (who.at === 'known') setProblem((p) => (p?.key === 'signedOut' ? null : p));
    };
    const back = () => {
      if (document.visibilityState === 'visible') void ask(false);
    };
    void ask(true);
    document.addEventListener('visibilitychange', back);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', back);
    };
  }, [member]);

  const signedOut = reader.at === 'signedOut' || problem?.key === 'signedOut';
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

  const send = async () => {
    if (busy || !check.ok) return field.current?.focus();
    if (tried.current?.words !== check.text) tried.current = { words: check.text, key: newKey() };
    setBusy(true);
    setProblem(null);
    const answer = await sendComment(postId, { key: tried.current.key, body: check.text }, lang);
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
        <span className="own-words min-w-0">
          {!signedOut && reader.at === 'known' ? t('compose.comment.everybody', { name: reader.name }) : reader.at !== 'asked' && t('compose.comment.everybody.nameless')}
        </span>
      </p>
      <div role="alert" className="text-small text-fg empty:absolute" data-testid="comment-problem">
        {signedOut ? t('compose.comment.signedOut') : problem ? actLine(problem, t) : tooLong && (over > 0 ? t('compose.comment.over', { n: over }) : t('compose.comment.heavy'))}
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
          onClick={() => void send()}
          aria-disabled={busy || !check.ok || undefined}
          className={cn(!check.ok && 'opacity-60')}
          icon={busy ? <LoaderCircle aria-hidden className="dm-spinner size-5" /> : undefined}
          data-testid="comment-send"
        >
          {t(busy ? 'compose.comment.sending' : 'compose.comment.send')}
        </Button>
      )}
    </div>
  );
}
