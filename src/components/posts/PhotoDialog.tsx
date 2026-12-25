'use client';

// The frame of the two sheets for a post's photos, the camera (PostCamera.tsx) and the blur editor
// (BlurEditorLazy.tsx). It is the browser's <dialog>, as the Join sheet's and the post sheet's are, and it
// can stand over the post sheet: one history entry, so that X, Escape, the backdrop and the phone's Back
// each close this sheet alone. Not ui/Sheet, the map's: that one follows the finger, which marks here.

import { X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';

interface Frame {
  close: () => void;
  /** The focus goes to the title: what had it is gone. */
  toTitle: () => void;
}
const FrameContext = createContext<Frame>({ close() {}, toTitle() {} });
/** For what stands in the frame. */
export const useFrame = () => useContext(FrameContext);

export interface PhotoDialogProps {
  /** What its test ids and its history entry are called by. */
  name: string;
  title: string;
  /** Something is under way whose answer belongs in the sheet: X, Escape and the backdrop wait for it. */
  held?: boolean;
  /** Something is being made that goes into the sheet under this one: whoever closes it meanwhile is out once that is there. */
  making?: boolean;
  /** What it was open for is over: it closes. */
  leave?: boolean;
  /** At once when it closes, however that is done. */
  onShut?: () => void;
  /** The sheet is closed and its history entry is gone. */
  onClose: () => void;
  children: ReactNode;
  'data-mode'?: string;
}

export function PhotoDialog({ name, title, held = false, making = false, leave = false, onShut, onClose, children, ...rest }: PhotoDialogProps) {
  const { t } = useI18n();
  const id = useId();
  const mark = `__deshmap-${name}`;
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** The sheet's own history entry is still there. */
  const entry = useRef(false);
  const [leaving, setLeaving] = useState(false);
  const close = useCallback(() => (making ? setLeaving(true) : dialog.current?.close()), [making]);
  const frame = useMemo<Frame>(() => ({ close, toTitle: () => heading.current?.focus() }), [close]);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (!d.open) d.showModal();
    heading.current?.focus({ preventScroll: true });
    // `__NA` is the mark of Next's router, which a page's entry lacks after a tap on a link within the page (ui/sheet-entry.ts).
    if (history.state?.[mark] !== true) history.pushState({ ...history.state, __NA: true, [mark]: true }, '');
    entry.current = true;
    const onPop = () => {
      if (history.state?.[mark] === true) return;
      entry.current = false;
      d.close();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [mark]);

  useEffect(() => {
    if (leave || (leaving && !making)) dialog.current?.close();
  }, [leave, leaving, making]);

  // Said once the entry is gone: what comes after may draw the page again, and the step back would throw that away.
  const closed = (event: SyntheticEvent) => {
    event.stopPropagation(); // React hands it on to the sheet under this one, which would close as well.
    onShut?.();
    if (!entry.current) return onClose();
    entry.current = false;
    window.addEventListener('popstate', () => onClose(), { once: true });
    history.back();
  };

  return (
    <dialog
      ref={dialog}
      onClose={closed}
      // Android's Back asks the open dialog first.
      onCancel={(event) => {
        event.stopPropagation();
        if (held || making) event.preventDefault();
        if (making) close();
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
      data-testid={`${name}-sheet`}
      {...rest}
      // A finger that marks a part is no swipe from one pane to the next (Panes.tsx).
      data-no-swipe
      className="m-0 h-[100dvh] max-h-none w-full max-w-none overscroll-contain bg-transparent p-0 backdrop:bg-black/40"
    >
      <div className="pointer-events-none flex h-full justify-center sm:items-center sm:p-6">
        <div
          className="pointer-events-auto flex h-full w-full animate-[dm-toast-in_260ms_var(--ease-settle)] flex-col overflow-x-hidden overflow-y-auto overscroll-contain bg-bg pt-[env(safe-area-inset-top,0px)] text-left shadow-sheet sm:h-[min(52rem,100%)] sm:max-w-[36rem] sm:rounded-card"
          data-testid={`${name}-panel`}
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
              data-testid={`${name}-close`}
            >
              <X aria-hidden className="size-5" />
            </button>
          </header>
          <FrameContext value={frame}>{children}</FrameContext>
        </div>
      </div>
    </dialog>
  );
}
