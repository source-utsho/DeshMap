'use client';

// What a member writes and sends (docs/specs/network-3-posts, C3 to C6, C8): the page the post is for,
// the words, the photos (PostPhotos.tsx), and before anything is typed who will see them, under which
// name, and what must not be in them. Nothing typed is blocked, changed or cut, and nothing is lost:
// post-draft.ts holds it. The frame around it, with every way to close it, is PostSheetLazy.tsx.

import { BookOpenText, Eye, LoaderCircle, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { SAID } from '@/components/join/join-client';
import { useI18n } from '@/components/providers/I18nProvider';
import { buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';
import { cleanText, letterCount } from '@/lib/contrib/rules';
import { dhakaParts, formatCount, formatDateTime, formatPercent, formatTime } from '@/lib/format';
import type { Translator } from '@/lib/i18n';
import type { Lang } from '@/lib/i18n/lang';
import { postPath } from '@/lib/posts/paths';
import { checkPostText, MAX_POST_LETTERS } from '@/lib/posts/text';
import type { PostState, SheetPage } from '@/lib/posts/types';
import { ComposeWords } from './ComposeWords';
import { keepMade } from './list';
import { PostDraft, tryAgain, type DraftProblem, type DraftState, type SentPost } from './post-draft';
import { PostPhotos } from './PostPhotos';
import type { PostSheetPartProps } from './PostSheetLazy';
import { useReader } from './reader';

export interface PostSheetOwnProps extends Omit<PostSheetPartProps, 'page'> {
  page?: SheetPage;
  /** The page was chosen in the sheet a moment ago: on with the words. Else the title has the focus, and no keyboard hides what is to be read first. */
  toWords?: boolean;
  /** Chosen in the sheet, and another one can be. */
  onAnother?: () => void;
  /** Of the work's site, under the page: "Pin it here", "Is this the site?" (../capture/WhichWork.tsx). */
  site?: ReactNode;
}

/** For a page. The frame takes PageChooser.tsx where there is none. */
export function PostSheet({ page, ...props }: PostSheetOwnProps) {
  return (
    page && (
      <ComposeWords>
        <Sheet page={page} {...props} />
      </ComposeWords>
    )
  );
}

/** Only a post that everybody can see is said to be live. */
const saidOf = (state: PostState) => (state === 'public' ? 'compose.sheet.sent' : 'compose.sheet.sent.notShown');
const pinSaid = ({ pin }: SentPost, t: Translator) => pin && t(`compose.sent.pin.${pin}`);
const siteSaid = ({ site }: SentPost, t: Translator) => site && t(`compose.sent.site.${site}`);

function problemLine(problem: DraftProblem, photos: DraftState['photos'], lang: Lang, t: Translator): string {
  switch (problem.key) {
    case 'refused':
      // With the phone's date and time: a clock that is wrong is what the member can put right.
      return t(`compose.photo.refused.${problem.reason}`, { n: photos.findIndex((photo) => photo.id === problem.photo) + 1, time: formatDateTime(Date.now(), lang) });
    case 'unsent':
      return t('compose.photo.unsent');
    case 'offline':
    case 'failed':
      return t(`compose.${photos.length > 0 ? 'photo' : 'sheet'}.${problem.key}`);
  }
  if (!('from' in problem)) return t(`compose.sheet.${problem.key}`);
  const at = formatTime(problem.from, lang);
  const tonight = dhakaParts(problem.from)?.day !== dhakaParts(Date.now())?.day;
  const time = tonight ? t('compose.sheet.tonight', { time: at }) : at;
  return problem.key === 'photos' ? t('compose.photo.hour', { time }) : t(`compose.sheet.${problem.key}`, { time });
}

/**
 * Does it once no sheet is open. A refresh under one would leave that one's history entry behind, and
 * its closing, a step back in the history, throws away a refresh that is on its way.
 */
function onceClear(act: () => void): void {
  const sheet = document.querySelector('dialog[open]');
  if (!sheet) return act();
  sheet.addEventListener('close', () => setTimeout(() => onceClear(act), 400), { once: true });
}

function Sheet({ page, draft: given, by, limits, onDraft, onPosted, onSignIn, close, onSent, toWords, onAnother, site }: PostSheetOwnProps & { page: SheetPage }) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [draft] = useState(() => given ?? new PostDraft(by));
  const { words, photos, photosGone, sending, upload, problem, sent, known } = useSyncExternalStore(draft.subscribe, draft.get, draft.get);
  const { kind, id } = page;
  const { reader, look } = useReader((member) => draft.readBy(member, { kind, id }));
  const [asking, setAsking] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (toWords) box.current?.focus();
  }, [toWords]);

  useEffect(() => draft.drawnFor(by), [draft, by]);
  useEffect(() => {
    onDraft(draft);
    draft.open();
    return () => draft.close();
  }, [draft, onDraft]);

  /** Before the camera comes on again in a tab that was hidden. */
  const stillIn = useCallback(async () => (await look()).at !== 'signedOut', [look]);

  const sentLine = sent && t(saidOf(sent.state));
  useEffect(() => {
    if (sentLine) onSent(sentLine, () => router.refresh());
  }, [sentLine, onSent, router]);

  const check = checkPostText(words);
  const letters = letterCount(cleanText(words));
  const tooLong = !check.ok && check.reason === 'too_long';
  const signedOut = reader.at === 'signedOut' || problem?.key === 'signedOut';
  const nameless = !signedOut && reader.at === 'failed';
  // Where "here" is, only a photo says.
  const placeless = kind === 'here' && photos.length === 0;
  const nothing = placeless || (!check.ok && (tooLong || photos.length === 0));
  const waits = reader.at !== 'known' || nothing || (problem !== null && ['blocked', 'gone', 'refused'].includes(problem.key));
  const busy = sending || asking;
  const line = signedOut
    ? [t('compose.sheet.signedOut'), words.trim() && t('compose.sheet.wordsStay'), photos.length > 0 && t('compose.photo.stay')].filter(Boolean).join(' ')
    : nameless
      ? t('compose.sheet.nameless')
      : problem && problemLine(problem, photos, lang, t);

  const post = async () => {
    const became = await draft.send(page);
    if (became && 'id' in became && became.state === 'public' && page.kind !== 'here') {
      keepMade(became.id, page);
      onPosted?.(became.id, page);
    }
    const key = became && 'key' in became ? became.key : null;
    // The post of an earlier try is not on the page behind yet.
    if (key === 'already') onceClear(() => router.refresh());
    // Under whose name it would stand now, before anything can be tapped again.
    if (key === 'another' && draft.shown) await askAgain();
    if (!became || draft.shown) return;
    // The sheet was closed while the post was on its way.
    if ('id' in became) {
      toast([t(saidOf(became.state)), pinSaid(became, t), siteSaid(became, t)].filter(Boolean).join(' '), SAID);
      onceClear(() => router.refresh());
    } else {
      // "Tap Post again" only where that can help.
      toast(tryAgain(became) ? t('compose.sheet.later') : problemLine(became, draft.get().photos, lang, t), SAID);
    }
  };

  /** Asks again who is signed in: somebody may have signed in meanwhile, in another tab. */
  const askAgain = async () => {
    setAsking(true);
    const who = await look();
    setAsking(false);
    return who;
  };
  const signIn = async () => {
    if ((await askAgain()).at !== 'signedOut') return;
    draft.leaveToSignIn(page);
    close(onSignIn);
  };

  if (sent) {
    return (
      <div className="flex flex-none flex-col gap-2 px-4 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))]" data-testid="post-sent">
        {sent.pin && (
          <p className="text-body text-fg" data-testid="post-sent-pin">
            {pinSaid(sent, t)}
          </p>
        )}
        {/* It changes once the answer is there. */}
        <p role="status" className="text-body text-fg empty:absolute" data-testid="post-sent-site">
          {siteSaid(sent, t)}
        </p>
        {/* In place of the sheet's own history entry, so that one step back is the page. It is drawn anew once the post is left (OpenPost.tsx): a refresh here would hold up that step back. */}
        <Link href={postPath(sent.id)} replace prefetch={false} className={buttonClass('outline', 'w-full no-underline')} data-testid="post-see">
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
        <div className="flex items-center gap-3">
          <p className="min-w-0 flex-1 text-small text-muted" data-testid="post-for" data-page={`${kind}:${id}`}>
            {t('compose.sheet.page')} <span className="line-clamp-2 text-body font-medium text-fg">{page.name}</span>
          </p>
          {onAnother && (
            // Not while the post is on its way: it goes to this page.
            <button type="button" aria-disabled={sending || undefined} onClick={sending ? undefined : onAnother} className={buttonClass('outline', 'min-h-11 flex-none px-4 text-small aria-disabled:opacity-50')} data-testid="post-another">
              {t('compose.choose.another')}
            </button>
          )}
        </div>
        {site}
        <div>
          {/* The count stands above the box: below it, the phone's keyboard would hide it. */}
          <div className="flex items-end justify-between gap-3 text-small">
            <label htmlFor="post-words" className="min-w-0 font-semibold text-fg">
              {t('compose.sheet.words')}
            </label>
            <span id="post-count" className={cn('num flex-none', tooLong ? 'font-semibold text-st-overdue' : 'text-muted')} data-testid="post-count">
              {formatCount(letters, lang)}/{formatCount(MAX_POST_LETTERS, lang)}
            </span>
          </div>
          <textarea
            id="post-words"
            ref={box}
            value={words}
            readOnly={sending}
            onChange={(event) => draft.write(event.target.value)}
            rows={5}
            aria-invalid={tooLong || undefined}
            aria-describedby="post-count post-private"
            className={cn(
              'mt-1.5 field-sizing-content block max-h-[max(9rem,calc(var(--post-vh,100dvh)-20rem))] min-h-36 w-full resize-none rounded-2xl border bg-surface px-4 py-3 text-body text-fg focus:outline-2 focus:-outline-offset-1',
              tooLong ? 'border-st-overdue focus:outline-st-overdue' : 'border-line focus:outline-accent',
            )}
            data-testid="post-words"
          />
        </div>
        <PostPhotos
          draft={draft}
          photos={photos}
          gone={photosGone}
          ofWork={kind === 'work'}
          limits={limits}
          still={sending || signedOut || !known}
          refused={problem?.key === 'refused' ? problem.photo : null}
          stillIn={stillIn}
        />
        <ul className="flex flex-col gap-2 text-small text-fg">
          <li className="flex gap-2">
            <Eye aria-hidden className="mt-0.5 size-4 flex-none text-muted" />
            {reader.at === 'known' && !signedOut ? (
              <span className="own-words min-w-0" data-testid="post-name-line">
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
          {placeless ? t('compose.here.needsPhoto') : tooLong ? (letters > MAX_POST_LETTERS ? t('compose.sheet.over', { n: letters - MAX_POST_LETTERS }) : t('compose.sheet.heavy')) : ''}
        </p>
        <p role="alert" className="text-small font-medium text-st-overdue not-empty:mb-2" data-testid="post-problem">
          {line ?? ''}
        </p>
        {problem?.key === 'already' && !signedOut && !nameless && (
          // In a tab of its own: what is written here stays.
          <a href={postPath(problem.post)} target="_blank" className={buttonClass('outline', 'mb-2 w-full no-underline')} data-testid="post-already">
            {t('compose.sheet.see')}
          </a>
        )}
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
        >
          {busy && <LoaderCircle aria-hidden className="dm-spinner size-5" />}
          {sending
            ? upload
              ? `${t('compose.photo.sending', { n: upload.nth, total: upload.of })} ${formatPercent(upload.pct / 100, lang)}`
              : t('compose.sheet.sending')
            : signedOut
              ? t('compose.sheet.signIn')
              : nameless || tryAgain(problem)
                ? t('common.action.retry')
                : t('compose.post.button')}
        </button>
      </div>
    </>
  );
}
