'use client';

// What a member writes and sends (docs/specs/network-3-posts, C4 to C6, C8): the page the post is for,
// the words, and before anything is typed who will see them, under which name, and what must not be in
// them. Nothing typed is blocked, changed or cut, and nothing is lost: post-draft.ts holds it. The
// frame around it, with every way to close it, is PostSheetLazy.tsx.

import { BookOpenText, Eye, LoaderCircle, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { SAID } from '@/components/join/join-client';
import { I18nProvider, useI18n } from '@/components/providers/I18nProvider';
import { buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';
import { cleanText, letterCount } from '@/lib/contrib/rules';
import { dhakaParts, formatTime } from '@/lib/format';
import type { Translator } from '@/lib/i18n';
import type { Lang } from '@/lib/i18n/lang';
import { compose as composeBn } from '@/lib/i18n/messages/bn/compose';
import { compose as composeEn } from '@/lib/i18n/messages/en/compose';
import { postPath } from '@/lib/posts/paths';
import { checkPostText, MAX_POST_LETTERS } from '@/lib/posts/text';
import { takeName } from './my-name';
import { keepWords, PostDraft, type DraftProblem } from './post-draft';
import type { PostSheetPartProps } from './PostSheetLazy';

const WORDS = { bn: { compose: composeBn }, en: { compose: composeEn } };

export function PostSheet(props: PostSheetPartProps) {
  const { lang } = useI18n();
  return (
    <I18nProvider lang={lang} messages={WORDS[lang]}>
      <Sheet {...props} />
    </I18nProvider>
  );
}

/** Whose name the post will stand under: a member has to have seen it before they can post. */
type Reader = { at: 'asked' } | { at: 'known'; name: string } | { at: 'signedOut' } | { at: 'failed' };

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

function problemLine(problem: DraftProblem, lang: Lang, t: Translator): string {
  if (!('from' in problem)) return t(`compose.sheet.${problem.key}`);
  const time = formatTime(problem.from, lang);
  const tonight = dhakaParts(problem.from)?.day !== dhakaParts(Date.now())?.day;
  return t(`compose.sheet.${problem.key}`, { time: tonight ? t('compose.sheet.tonight', { time }) : time });
}

function Sheet({ page, draft: given, onDraft, onSignIn, close, onSent }: PostSheetPartProps) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [draft] = useState(() => given ?? new PostDraft());
  const { words, sending, problem, sent } = useSyncExternalStore(draft.subscribe, draft.get, draft.get);
  const [reader, setReader] = useState<Reader>({ at: 'asked' });
  const [asking, setAsking] = useState(false);
  const { kind, id } = page;

  useEffect(() => {
    onDraft(draft);
    draft.open({ kind, id });
    return () => draft.close();
  }, [draft, onDraft, kind, id]);

  // Asked as the sheet opens, and again when the member comes back to this tab: in another one somebody
  // may have signed out, or in, and the post would go under a name that does not stand here.
  useEffect(() => {
    let live = true;
    const ask = (first: boolean) => void readName().then((who) => live && (first || who.at !== 'failed') && setReader(who));
    const back = () => {
      if (document.visibilityState === 'visible') ask(false);
    };
    ask(true);
    document.addEventListener('visibilitychange', back);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', back);
    };
  }, []);

  const sentLine = sent && t(sent.state === 'public' ? 'compose.sheet.sent' : 'compose.sheet.sent.notShown');
  useEffect(() => {
    if (sentLine) onSent(sentLine, () => router.refresh());
  }, [sentLine, onSent, router]);

  const check = checkPostText(words);
  const letters = letterCount(cleanText(words));
  const tooLong = !check.ok && check.reason === 'too_long';
  const signedOut = reader.at === 'signedOut' || problem?.key === 'signedOut';
  const nameless = !signedOut && reader.at === 'failed';
  const waits = reader.at !== 'known' || !check.ok || problem?.key === 'blocked' || problem?.key === 'gone';
  const busy = sending || asking;
  const line = signedOut
    ? `${t('compose.sheet.signedOut')}${words.trim() ? ` ${t('compose.sheet.wordsStay')}` : ''}`
    : nameless
      ? t('compose.sheet.nameless')
      : problem && problemLine(problem, lang, t);

  const post = async () => {
    await draft.send(page);
    if (draft.shown) return;
    // The sheet was closed while the post was on its way.
    const { sent, words } = draft.get();
    if (sent) {
      toast(t(sent.state === 'public' ? 'compose.sheet.sent' : 'compose.sheet.sent.notShown'), SAID);
      // Under another sheet that is open by now a refresh would leave that one's history entry behind.
      if (!document.querySelector('dialog[open]')) router.refresh();
    } else {
      keepWords(page, words); // The page may have been left as well.
      toast(t('compose.sheet.later'), SAID);
    }
  };

  /** Asks again who is signed in: somebody may have signed in meanwhile, in another tab. */
  const askAgain = async () => {
    setAsking(true);
    const who = await readName();
    setAsking(false);
    setReader(who);
    if (who.at === 'known') draft.open(page);
    return who;
  };
  const signIn = async () => {
    if ((await askAgain()).at !== 'signedOut') return;
    draft.leaveToSignIn(page);
    close(onSignIn);
  };

  if (sent) {
    return (
      <div
        className="flex flex-none flex-col gap-2 px-4 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))]"
        // The second click of a double tap on "Post" lands on what took its place: it asks for neither.
        onClickCapture={(event) => {
          if (event.detail < 2) return;
          event.preventDefault();
          event.stopPropagation();
        }}
        data-testid="post-sent"
      >
        {/* In place of the sheet's own history entry, so that one step back is the page; and that page is drawn anew. */}
        <Link href={postPath(sent.id)} replace prefetch={false} onNavigate={() => void setTimeout(() => router.refresh())} className={buttonClass('outline', 'w-full no-underline')} data-testid="post-see">
          {t('compose.sheet.see')}
        </Link>
        <button type="button" onClick={() => close()} className={buttonClass('primary', 'w-full')} data-testid="post-done">
          {t('common.action.close')}
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pt-1 pb-3">
        <p className="text-small text-muted" data-testid="post-for">
          {t('compose.sheet.page')} <span className="line-clamp-2 text-body font-medium text-fg">{page.name}</span>
        </p>
        <div>
          {/* The count stands above the box: below it, the phone's keyboard would hide it. */}
          <div className="flex items-end justify-between gap-3 text-small">
            <label htmlFor="post-words" className="min-w-0 font-semibold text-fg">
              {t('compose.sheet.words')}
            </label>
            <span id="post-count" className={cn('num flex-none', tooLong ? 'font-semibold text-st-overdue' : 'text-muted')} data-testid="post-count">
              {t('compose.sheet.count', { n: letters, max: MAX_POST_LETTERS })}
            </span>
          </div>
          <textarea
            id="post-words"
            value={words}
            readOnly={sending}
            onChange={(event) => draft.write(event.target.value)}
            rows={5}
            aria-invalid={tooLong || undefined}
            aria-describedby="post-count post-private"
            className={cn(
              'mt-1.5 field-sizing-content block max-h-[max(9rem,calc(var(--post-vh,100dvh)-15rem))] min-h-36 w-full resize-none rounded-2xl border bg-surface px-4 py-3 text-body text-fg focus:outline-2 focus:-outline-offset-1',
              tooLong ? 'border-st-overdue focus:outline-st-overdue' : 'border-line focus:outline-accent',
            )}
            data-testid="post-words"
          />
        </div>
        {/* The photos stand here (card 9), and are part of the draft: its key goes with them, and "Post" need not wait for words. */}
        <ul className="flex flex-col gap-2 text-small text-fg">
          <li className="flex gap-2">
            <Eye aria-hidden className="mt-0.5 size-4 flex-none text-muted" />
            {reader.at === 'known' && !signedOut ? (
              <span className="min-w-0 break-words" data-testid="post-name-line">
                {t('compose.sheet.everybody', { name: reader.name })}
              </span>
            ) : reader.at === 'asked' ? (
              <Skeleton className="mt-0.5 h-4 w-10/12" />
            ) : (
              <span>{t('compose.sheet.everybody.nameless')}</span>
            )}
          </li>
          <li className="flex gap-2">
            <ShieldAlert aria-hidden className="mt-0.5 size-4 flex-none text-muted" />
            <span id="post-private" data-testid="post-private">
              {t('compose.sheet.private')}
            </span>
          </li>
          <li className="flex gap-2">
            <BookOpenText aria-hidden className="mt-3.5 size-4 flex-none text-muted" />
            {/* In a tab of its own: what is written here stays. */}
            <a href="/post-rules" target="_blank" className="inline-flex min-h-11 items-center font-medium text-accent" data-testid="post-rules">
              {t('compose.sheet.rules')}
            </a>
          </li>
        </ul>
      </div>
      <div className="flex-none border-t border-line px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
        {/* Why "Post" waits, and what went wrong: beside the button, in sight above the keyboard. */}
        <p role="status" className="text-small font-medium text-st-overdue not-empty:mb-2" data-testid="post-over">
          {tooLong ? (letters > MAX_POST_LETTERS ? t('compose.sheet.over', { n: letters - MAX_POST_LETTERS }) : t('compose.sheet.heavy')) : ''}
        </p>
        <p role="alert" className="text-small font-medium text-st-overdue not-empty:mb-2" data-testid="post-problem">
          {line ?? ''}
        </p>
        <button
          type="button"
          // Waiting for an answer it keeps the focus, which a disabled button would lose.
          disabled={!signedOut && !nameless && !busy && waits}
          aria-disabled={busy || undefined}
          aria-busy={busy || undefined}
          onClick={() => {
            if (!busy) void (signedOut ? signIn() : nameless ? askAgain() : post());
          }}
          className={buttonClass('primary', 'w-full')}
          data-testid="post-send"
          data-does={signedOut ? 'sign-in' : nameless ? 'name' : 'post'}
        >
          {busy && <LoaderCircle aria-hidden className="dm-spinner size-5" />}
          {sending
            ? t('compose.sheet.sending')
            : signedOut
              ? t('compose.sheet.signIn')
              : nameless || (problem && ['offline', 'network', 'failed'].includes(problem.key))
                ? t('common.action.retry')
                : t('compose.post.button')}
        </button>
      </div>
    </>
  );
}
