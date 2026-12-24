'use client';

// "See all" of Pages to follow (SPEC A22, card C6): the whole answer the row draws from, grouped
// Places, Offices, Firms, Works, from the same answer (no second request). What was followed before
// it opened is left out; what is followed while it is open stays, pressed, so a tap can be undone.
// The browser's own <dialog>. Escape closes it and nothing behind it, and the focus goes back to
// "See all". NowView holds it, not the row: a Follow in here may draw the row afresh, or leave it
// with nothing to offer, and this must stay open under the finger.

import { X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { FollowButton } from '@/components/follow/FollowButton';
import { useI18n } from '@/components/providers/I18nProvider';
import { groupAll, type SuggestAnswer } from '@/lib/now/suggest-pick';
import { followedKey, suggestionHref, suggestionName, suggestionWhy, useFollowedKeys } from './Suggestions';

export function SuggestAll({ answer, onClose }: { answer: SuggestAnswer; onClose: () => void }) {
  const { t, lang } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const followed = useFollowedKeys();
  // Taken once, when it opens.
  const [hidden] = useState(() => followed);
  const groups = groupAll(answer, new Set()).map((g) => ({ ...g, items: g.items.filter((s) => !hidden.has(followedKey(s))) })).filter((g) => g.items.length > 0);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (!d.open) d.showModal();
    // Claimed here: Panes reads an Escape nobody claimed as "back to the map" (Panes.tsx).
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      d.close();
    };
    d.addEventListener('keydown', onKey);
    return () => d.removeEventListener('keydown', onKey);
  }, []);

  const closed = () => {
    onClose();
    // The browser gives the focus back to "See all" when it is still the same button. When the row
    // was drawn afresh meanwhile, or is gone, the new button or the feed pane takes it.
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      (document.querySelector<HTMLElement>('[data-testid="suggest-all-open"]') ?? document.getElementById('pane-stories'))?.focus({ preventScroll: true });
    });
  };

  return (
    <dialog
      ref={dialog}
      onClose={closed}
      onClick={(e) => {
        if (e.target === e.currentTarget) dialog.current?.close();
      }}
      aria-labelledby="suggest-all-heading"
      className="m-auto h-[100dvh] max-h-[100dvh] w-full max-w-[28rem] bg-transparent p-0 backdrop:bg-black/40 sm:h-auto sm:max-h-[85dvh]"
      data-testid="suggest-all"
    >
      <div className="flex h-full max-h-[inherit] flex-col overflow-hidden bg-bg sm:rounded-card">
        <header className="flex flex-none items-center gap-2 border-b border-line py-1 pr-1 pl-4">
          <h2 id="suggest-all-heading" className="min-w-0 flex-1 text-title font-bold text-fg">
            {t('now.following.pages')}
          </h2>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="pressable tap inline-flex items-center justify-center rounded-full text-fg hover:bg-surface-2"
            aria-label={t('now.suggest.close')}
            autoFocus
            data-testid="suggest-all-close"
          >
            <X aria-hidden className="size-5" />
          </button>
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pt-3 pb-6">
          {groups.map((g) => (
            <section key={g.kind} aria-labelledby={`suggest-group-${g.kind}`} data-testid="suggest-group" data-kind={g.kind}>
              <h3 id={`suggest-group-${g.kind}`} className="text-small font-semibold text-muted">
                {t(`now.suggest.group.${g.kind}`)}
              </h3>
              <ul className="mt-1 flex flex-col divide-y divide-line">
                {g.items.map((s) => (
                  <li key={followedKey(s)} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <Link href={suggestionHref(s)} className="clamp-2 text-small font-semibold break-words text-fg no-underline">
                        {suggestionName(s, lang)}
                      </Link>
                      <p className="num mt-0.5 text-caption text-muted" data-testid="suggest-why">
                        {suggestionWhy(s, answer.area, t, lang)}
                      </p>
                    </div>
                    <FollowButton kind={s.kind} id={s.id} className="min-h-11 flex-none px-3 text-small" />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </dialog>
  );
}
