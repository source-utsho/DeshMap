'use client';

// The post sheet as the "Post" button opens it: its frame, at once, and in it what is written and sent
// (PostSheet.tsx), which is code of its own, fetched on pointer-down with the member's name (PLAN §2 q).
// The frame is the browser's <dialog>, as the Join sheet's is: one history entry, so that X, Escape, the
// backdrop and the phone's Back each close it and stay on the page. When the sheet's code does not come,
// the frame says so and offers to try again.

import { X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { buttonClass } from '@/components/ui/Button';
import { again } from '@/components/ui/lazy-part';
import { Skeleton } from '@/components/ui/Skeleton';
import type { PageRef, PhotoLimits } from '@/lib/posts/types';
import { askName } from './my-name';
import type { PostDraft, TakenPhoto } from './post-draft';

const MARK = '__deshmapPost';

/** The page a post is for, with its name as its own header gives it to this reader. */
export interface PostPage extends PageRef {
  name: string;
}

export interface PostSheetProps {
  page: PostPage;
  title: string;
  /** What was being written when the sheet was last closed. Without it the sheet makes one and hands it out: whoever holds it keeps the words. */
  draft?: PostDraft;
  onDraft: (draft: PostDraft) => void;
  /** What a photo's position must keep to: photoLimits() of the server. */
  limits: PhotoLimits;
  /** A photo that was taken before the sheet opened: a new draft begins with it. */
  initialPhoto?: TakenPhoto;
  /** Signed out meanwhile, and the member wants to sign in again. The sheet has closed. */
  onSignIn: () => void;
  onClose: () => void;
}

/** What the sheet's own code gets from the frame. */
export interface PostSheetPartProps extends Omit<PostSheetProps, 'title' | 'onClose'> {
  /** Closes the sheet; `then` comes once its history entry is gone: that step back throws away a refresh that is still on its way. */
  close: (then?: () => void) => void;
  /** The post is there: the title says so, and `then` comes when the sheet is closed, however that is done. */
  onSent: (title: string, then: () => void) => void;
}

/** The sheet's own code, once it is there. */
let part: ComponentType<PostSheetPartProps> | null = null;
const load = () => import('./PostSheet').then((m) => (part = m.PostSheet));

/** Fetches the sheet's code and the member's name. */
export function preloadPostSheet(): void {
  load().catch(() => {});
  askName();
}

export function PostSheetLazy({ page, title, onClose, ...rest }: PostSheetProps) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const then = useRef<(() => void) | null>(null);
  /** The sheet's own history entry is still there. Its mark alone does not tell: a refresh that was on its way when the sheet opened wipes it. */
  const entry = useRef(false);
  const [sheet, setSheet] = useState(() => (part ? { Part: part } : null));
  const [failed, setFailed] = useState(false);
  const [trying, setTrying] = useState(false);
  const [sent, setSent] = useState<string | null>(null);

  const close = useCallback((next?: () => void) => {
    if (next) then.current = next;
    dialog.current?.close();
  }, []);
  const onSent = useCallback((line: string, next: () => void) => {
    then.current = next;
    setSent(line);
    heading.current?.focus();
  }, []);

  useEffect(() => {
    if (part) return;
    let live = true;
    again(load).then(
      (Part) => live && setSheet({ Part }),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, []);

  // One history entry, so the phone's back button closes the sheet and stays on the page. Escape is
  // claimed: Panes reads an unclaimed one as "back to the map".
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (!d.open) d.showModal();
    heading.current?.focus({ preventScroll: true });
    // `__NA` is the mark of Next's router, which a page's entry lacks after a tap on a link within the page (JoinSheet.tsx).
    if (history.state?.[MARK] !== true) history.pushState({ ...history.state, __NA: true, [MARK]: true }, '');
    entry.current = true;
    const onPop = () => {
      if (history.state?.[MARK] === true) return;
      entry.current = false;
      d.close();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // The keyboard covers the bottom of the screen without resizing the page (Android Chrome's default):
  // the sheet goes up by what the visible part lost, and what is being written stays in sight.
  useEffect(() => {
    const view = window.visualViewport;
    const d = dialog.current;
    if (!view || !d) return;
    const fit = () => {
      d.style.setProperty('--post-kb', `${Math.round(Math.max(0, window.innerHeight - view.height - view.offsetTop))}px`);
      d.style.setProperty('--post-vh', `${Math.round(view.height)}px`);
      if (document.activeElement instanceof HTMLTextAreaElement && d.contains(document.activeElement)) document.activeElement.scrollIntoView({ block: 'nearest' });
    };
    fit();
    view.addEventListener('resize', fit);
    view.addEventListener('scroll', fit);
    return () => {
      view.removeEventListener('resize', fit);
      view.removeEventListener('scroll', fit);
    };
  }, []);

  const closed = () => {
    const next = then.current;
    then.current = null;
    if (entry.current) {
      entry.current = false;
      if (next) window.addEventListener('popstate', next, { once: true });
      history.back();
    } else {
      next?.();
    }
    onClose();
  };

  const retry = () => {
    setTrying(true);
    load().then(
      (Part) => {
        heading.current?.focus();
        setSheet({ Part });
      },
      () => setTrying(false),
    );
  };

  return (
    <dialog
      ref={dialog}
      onClose={closed}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        close();
      }}
      // The second click of a double tap on "Post", on the page or in the sheet, lands on whatever took
      // its place: the backdrop, the cross, "Close". It asks for nothing; `data-repeat` is for a button that
      // is tapped again and again, in a sheet over this one (PhotoDialog.tsx).
      onClickCapture={(event) => {
        if (event.detail < 2 || (event.target as Element).closest('[data-repeat]')) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      aria-labelledby="post-heading"
      data-testid="post-sheet"
      data-page={`${page.kind}:${page.id}`}
      className="m-0 h-[100dvh] max-h-none w-full max-w-none bg-transparent p-0 pb-[var(--post-kb,0px)] backdrop:bg-black/40 sm:pb-0"
    >
      <div className="pointer-events-none flex h-full items-end justify-center sm:items-center sm:p-6">
        <div
          className="pointer-events-auto flex max-h-[min(92dvh,calc(var(--post-vh,100dvh)-1rem))] w-full max-w-[28rem] animate-[dm-toast-in_260ms_var(--ease-settle)] flex-col overflow-hidden rounded-t-[1.25rem] bg-bg shadow-sheet sm:rounded-card"
          data-testid="post-panel"
        >
          <header className="flex flex-none items-center gap-1 py-1 pr-1 pl-4">
            <h2 id="post-heading" ref={heading} tabIndex={-1} aria-live="polite" className="min-w-0 flex-1 text-title font-bold text-fg outline-none" data-testid="post-title">
              {sent ?? title}
            </h2>
            <button type="button" aria-label={t('common.action.close')} data-testid="post-close" onClick={() => close()} className="pressable tap inline-flex items-center justify-center rounded-full text-fg hover:bg-surface-2">
              <X aria-hidden className="size-5" />
            </button>
          </header>
          {sheet ? (
            <sheet.Part page={page} {...rest} close={close} onSent={onSent} />
          ) : (
            <div className="flex flex-col gap-3 px-4 pt-1 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))]">
              <p role="alert" className="text-body text-fg empty:hidden" data-testid="post-part-failed">
                {failed ? t('common.error.part') : ''}
              </p>
              {failed ? (
                <button type="button" data-testid="post-part-retry" aria-disabled={trying || undefined} aria-busy={trying || undefined} onClick={trying ? undefined : retry} className={buttonClass('primary', 'w-full aria-disabled:opacity-50')}>
                  {t('common.error.retry')}
                </button>
              ) : (
                <>
                  <Skeleton className="h-5 w-8/12" />
                  <Skeleton className="h-36 w-full rounded-2xl" />
                  <Skeleton className="h-4 w-11/12" />
                  <Skeleton className="h-4 w-9/12" />
                  <Skeleton className="h-11 w-full rounded-full" />
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
