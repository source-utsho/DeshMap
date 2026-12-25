'use client';

// The sheet in which a member blurs parts of a photo of their own (docs/specs/network-3-posts, C17): its
// frame, at once, and in it the editor (BlurEditor.tsx), which is code of its own. The frame is the
// browser's <dialog>, as the Join sheet's and the post sheet's are, and it can stand over the post sheet:
// one history entry, so that X, Escape, the backdrop and the phone's Back each close this sheet alone.
// Not ui/Sheet, the map's: that one follows the finger, which marks here.

import { X } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, type ComponentType } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { buttonClass } from '@/components/ui/Button';
import { again } from '@/components/ui/lazy-part';
import { Skeleton } from '@/components/ui/Skeleton';
import type { BlurRect } from '@/lib/posts/blur-cells';
import type { BlurProblem } from './blur-photo';

const MARK = '__deshmapBlur';

/** The photo, and what becomes of the marks. */
export type BlurWork =
  /** Before it is sent: the answer is a new picture, blurred on the phone. The clear one never leaves it. */
  | { mode: 'phone'; picture: Blob; onDone: (blurred: Blob) => void }
  /** In a post already, by its address: the answer is the marks, in fractions of the photo. They stay on screen until this one answers null: blurred. */
  | { mode: 'server'; picture: string; onDone: (marks: readonly BlurRect[]) => Promise<BlurProblem | null> };

export type BlurEditorProps = BlurWork & {
  title: string;
  /** The sheet is closed and its history entry is gone. */
  onClose: () => void;
};

/** What the editor gets from the frame. */
export type BlurPartProps = BlurWork & {
  close: () => void;
  /** Something is under way whose answer belongs in the sheet: X, Escape and the backdrop wait for it. */
  hold: (on: boolean) => void;
};

/** The editor's code, once it is there. */
let part: ComponentType<BlurPartProps> | null = null;
const load = () => import('./BlurEditor').then((m) => (part = m.BlurEditor));

export function preloadBlurEditor(): void {
  load().catch(() => {});
}

export function BlurEditorLazy({ title, onClose, ...work }: BlurEditorProps) {
  const { t } = useI18n();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** The sheet's own history entry is still there. */
  const entry = useRef(false);
  const [held, hold] = useState(false);
  const [editor, setEditor] = useState(() => (part ? { Part: part } : null));
  const [failed, setFailed] = useState(false);
  const [trying, setTrying] = useState(false);
  const close = useCallback(() => dialog.current?.close(), []);

  useEffect(() => {
    if (part) return;
    let live = true;
    again(load).then(
      (Part) => live && setEditor({ Part }),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, []);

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

  // Said once the entry is gone: what comes after may draw the page again, and the step back would throw that away.
  const closed = () => {
    if (!entry.current) return onClose();
    entry.current = false;
    window.addEventListener('popstate', () => onClose(), { once: true });
    history.back();
  };

  const retry = () => {
    setTrying(true);
    load().then(
      (Part) => {
        heading.current?.focus();
        setEditor({ Part });
      },
      () => setTrying(false),
    );
  };

  return (
    <dialog
      ref={dialog}
      onClose={closed}
      // Android's Back asks the open dialog first.
      onCancel={(event) => {
        if (held) event.preventDefault();
      }}
      // Claimed: Panes reads an unclaimed Escape as "back to the map", and the sheet under this one stays.
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        if (!held) close();
      }}
      // The second click of a double tap lands on whatever took the first one's place and asks for nothing; `data-repeat` is for a button that is tapped again and again.
      onClickCapture={(event) => {
        if (event.detail < 2 || (event.target as Element).closest('[data-repeat]')) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !held) close();
      }}
      aria-labelledby={id}
      data-testid="blur-sheet"
      data-mode={work.mode}
      // A finger that marks a part is no swipe from one pane to the next (Panes.tsx).
      data-no-swipe
      className="m-0 h-[100dvh] max-h-none w-full max-w-none overscroll-contain bg-transparent p-0 backdrop:bg-black/40"
    >
      <div className="pointer-events-none flex h-full justify-center sm:items-center sm:p-6">
        <div
          className="pointer-events-auto flex h-full w-full animate-[dm-toast-in_260ms_var(--ease-settle)] flex-col overflow-x-hidden overflow-y-auto overscroll-contain bg-bg pt-[env(safe-area-inset-top,0px)] text-left shadow-sheet sm:h-[min(52rem,100%)] sm:max-w-[36rem] sm:rounded-card"
          data-testid="blur-panel"
        >
          <header className="flex flex-none items-center gap-1 py-1 pr-1 pl-4">
            <h2 id={id} ref={heading} tabIndex={-1} className="min-w-0 flex-1 text-title font-bold text-fg outline-none">
              {title}
            </h2>
            <button
              type="button"
              aria-label={t('common.action.close')}
              aria-disabled={held || undefined}
              onClick={() => held || close()}
              className="pressable tap inline-flex items-center justify-center rounded-full text-fg hover:bg-surface-2 aria-disabled:opacity-50"
              data-testid="blur-close"
            >
              <X aria-hidden className="size-5" />
            </button>
          </header>
          {editor ? (
            <editor.Part {...work} close={close} hold={hold} />
          ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pt-1 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))]">
              <p role="alert" className="text-body text-fg empty:absolute" data-testid="blur-part-failed">
                {failed ? t('common.error.part') : ''}
              </p>
              {failed ? (
                <button type="button" aria-disabled={trying || undefined} aria-busy={trying || undefined} onClick={trying ? undefined : retry} className={buttonClass('primary', 'w-full aria-disabled:opacity-50')} data-testid="blur-part-retry">
                  {t('common.error.retry')}
                </button>
              ) : (
                <>
                  <Skeleton className="min-h-0 w-full flex-1 rounded-2xl" />
                  <Skeleton className="h-4 w-11/12" />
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
