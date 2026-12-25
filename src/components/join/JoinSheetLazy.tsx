'use client';

// The join sheet as code of its own (B27): next/dynamic in a client module splits it into a chunk
// that is fetched only when the Join button is pressed (or its fragment is in the address). One
// loader is shared by the preload and the component, so pointer-down already starts the fetch.
//
// When that code does not come (the connection dropped), the shared stand-in of lazy-part would
// toast and close; the person would have to find the button again. Here the stand-in is a small
// sheet of its own instead: one line and "Try again" (C15 item 15). It is in this module, not in
// the sheet's chunk, because it must work when that chunk failed; its words are common words, so
// it costs the map's first load a few hundred bytes and no message.

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { buttonClass } from '@/components/ui/Button';
import { again } from '@/components/ui/lazy-part';
import type { JoinSheetProps } from './JoinSheet';

const load = () => import('./JoinSheet');
/** The sheet's own history entry (JoinSheet.tsx MARK): the stand-in takes the same one, so a sheet opened by "Try again" finds it and adds none. */
export const MARK = '__deshmapJoin';

export const JoinSheetLazy = dynamic<JoinSheetProps>(
  () =>
    again(load).then(
      (m) => m.JoinSheet,
      () => JoinSheetFailed,
    ),
  { ssr: false },
);

export function preloadJoinSheet(): void {
  load().catch(() => {});
}

function JoinSheetFailed(props: JoinSheetProps) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const [sheet, setSheet] = useState<{ C: ComponentType<JoinSheetProps> } | null>(null);
  const [failed, setFailed] = useState(false);
  const [trying, setTrying] = useState(false);
  const { address } = props;

  // next/dynamic keeps this stand-in once it was given it, so each showing first tries once more.
  useEffect(() => {
    let live = true;
    load().then(
      (m) => live && setSheet({ C: m.JoinSheet }),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, []);

  // Shown, it takes one history entry so the phone's back button closes it and stays on the page,
  // as the sheet does (C15 item 44); closed any other way, the entry goes with it.
  useEffect(() => {
    const d = dialog.current;
    if (!failed || !d) return;
    if (!d.open) d.showModal();
    if (history.state?.[MARK] !== true) history.pushState({ ...history.state, __NA: true, [MARK]: true }, '', address); // `__NA`: ui/sheet-entry.ts
    const onPop = () => {
      if (history.state?.[MARK] !== true) d.close();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [failed, address]);

  if (sheet) return <sheet.C {...props} />;
  if (!failed) return null;

  const retry = () => {
    setTrying(true);
    load().then(
      (m) => setSheet({ C: m.JoinSheet }),
      () => setTrying(false),
    );
  };
  const close = () => dialog.current?.close();

  return (
    <dialog
      ref={dialog}
      onClose={() => {
        if (history.state?.[MARK] === true) history.back();
        props.onClose();
      }}
      // Escape is claimed, as the sheet does: Panes reads an unclaimed one as "back to the map".
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      aria-labelledby="join-failed-line"
      data-testid="join-failed"
      className="m-0 h-[100dvh] max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-black/40"
    >
      <div className="pointer-events-none flex h-full items-end justify-center sm:items-center sm:p-6">
        <div className="pointer-events-auto flex w-full max-w-[28rem] flex-col gap-3 rounded-t-[1.25rem] bg-bg p-4 shadow-sheet sm:rounded-card">
          <p id="join-failed-line" role="alert" className="text-body text-fg">
            {t('common.error.part')}
          </p>
          <button type="button" data-testid="join-failed-retry" disabled={trying} aria-busy={trying} onClick={retry} className={buttonClass('primary', 'w-full')}>
            {t('common.error.retry')}
          </button>
          <button type="button" data-testid="join-failed-close" onClick={close} className={buttonClass('ghost', 'w-full')}>
            {t('common.action.close')}
          </button>
        </div>
      </div>
    </dialog>
  );
}
