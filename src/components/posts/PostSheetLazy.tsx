'use client';

// The post sheet as the "Post" button asks for it. For now a stand-in: its title and the ways to
// close it. Card 7 puts the real sheet behind the same two names, as code of its own that is
// fetched on pointer-down (as src/components/join/JoinSheetLazy.tsx does).

import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import type { PageRef } from '@/lib/posts/types';

const MARK = '__deshmapPost';

export interface PostSheetProps {
  /** The page the post is for. */
  page: PageRef;
  /** The name it will stand under. */
  member: string;
  title: string;
  onClose: () => void;
}

/** Fetches the sheet's code. The stand-in has none of its own. */
export function preloadPostSheet(): void {}

export function PostSheetLazy({ page, member, title, onClose }: PostSheetProps) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();

  // One history entry, so the phone's back button closes the sheet and stays on the page.
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (!d.open) d.showModal();
    if (history.state?.[MARK] !== true) history.pushState({ ...history.state, [MARK]: true }, '');
    const onPop = () => {
      if (history.state?.[MARK] !== true) d.close();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  return (
    <dialog
      ref={dialog}
      onClose={() => {
        if (history.state?.[MARK] === true) history.back();
        onClose();
      }}
      // Escape is claimed, as the join sheet does: Panes reads an unclaimed one as "back to the map".
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        close();
      }}
      // The second click of a double tap on "Post" lands here, on the backdrop: it is not a wish to close.
      onClick={(event) => {
        if (event.target === event.currentTarget && event.detail < 2) close();
      }}
      aria-labelledby="post-heading"
      data-testid="post-sheet"
      data-page={`${page.kind}:${page.id}`}
      data-member={member}
      className="m-0 h-[100dvh] max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-black/40"
    >
      <div className="pointer-events-none flex h-full items-end justify-center sm:items-center sm:p-6">
        <div className="pointer-events-auto flex w-full max-w-[28rem] items-center gap-1 rounded-t-[1.25rem] bg-bg py-1 pr-1 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] pl-4 shadow-sheet sm:rounded-card">
          <h2 id="post-heading" className="min-w-0 flex-1 text-title font-bold text-fg">
            {title}
          </h2>
          <button type="button" aria-label={t('common.action.close')} data-testid="post-close" onClick={close} className="pressable tap inline-flex items-center justify-center rounded-full text-fg hover:bg-surface-2">
            <X aria-hidden className="size-5" />
          </button>
        </div>
      </div>
    </dialog>
  );
}
