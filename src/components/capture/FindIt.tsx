'use client';

// "Find it" (docs/DESIGN.md "Capture and Find it"): the works around the visitor that have no exact
// site and are not purchases, the union they are in first, then the nearest unions with works to
// find. The phone picks the places from the map's own place tiles (findItPlaceIds) and asks for
// them by id (/api/findit): its position is never sent. Each work offers "I know where this is"
// (the capture flow with "Pin it here" offered, off by default) and "Add a photo". Loaded on demand
// by the live map's chip (src/components/live/LiveLayer.tsx). While people's posts are on, /capture sends the
// first on to "Place" on the contribute page: a pin with no photo (network step 3, C67).

import { Camera, MapPinPlus, RotateCcw, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { buttonClass } from '@/components/ui/Button';
import { WorkCard } from '@/components/work/WorkCard';
import type { PlaceRef, WorkCardData } from '@/lib/data/types';
import { placeName } from '@/lib/i18n';
import { findItPlaceIds, type TilePlace } from './near';

interface FindItPlace {
  place: PlaceRef;
  items: WorkCardData[];
  confirmed: number;
  total: number;
}

export interface FindItProps {
  /** The place the phone is in (the live map's area), first in the list. */
  current: string | null;
  /** Where the phone is and the place tiles it holds (LiveFollow.findItContext): used here, never sent. */
  context: { at: [number, number]; places: TilePlace[] } | null;
  onClose: () => void;
}

export function capturePath(recordId: string, know = false): string {
  return `/capture?work=${encodeURIComponent(recordId)}${know ? '&know=1' : ''}`;
}

export function FindIt({ current, context, onClose }: FindItProps) {
  const { lang, t } = useI18n();
  const ids = useMemo(() => (context ? findItPlaceIds(context.at, current, context.places) : current ? [current] : []), [context, current]);
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; places: FindItPlace[] }>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!ids.length) return;
    const ctl = new AbortController();
    fetch(`/api/findit?places=${ids.map(encodeURIComponent).join(',')}`, { signal: ctl.signal, credentials: 'same-origin' })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        setState({ kind: 'ready', places: ((await r.json()) as { places: FindItPlace[] }).places });
      })
      .catch((e: unknown) => {
        if (!(e instanceof DOMException && e.name === 'AbortError')) setState({ kind: 'error' });
      });
    return () => ctl.abort();
  }, [ids, attempt]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const places = state.kind === 'ready' ? state.places.filter((p) => p.items.length > 0) : [];

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="findit-h" className="fixed inset-0 z-50 flex flex-col bg-bg" data-testid="findit">
      <header className="flex items-center justify-between gap-2 border-b border-line px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
        <h2 id="findit-h" className="flex items-center gap-2 text-title font-semibold text-fg">
          <MapPinPlus aria-hidden className="size-5 text-accent" />
          {t('capture.findit.title')}
        </h2>
        <button type="button" onClick={onClose} aria-label={t('capture.close')} className="pressable flex size-11 items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-fg" data-testid="findit-close">
          <X aria-hidden className="size-5" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <p className="text-small text-muted">{t('capture.findit.intro')}</p>
        {!ids.length && <p className="mt-4 text-body text-fg">{t('capture.findit.needPlace')}</p>}
        {ids.length > 0 && state.kind === 'loading' && (
          <p className="mt-4 text-small text-muted" aria-live="polite">
            {t('capture.findit.loading')}
          </p>
        )}
        {state.kind === 'error' && (
          <div className="mt-4">
            <p className="text-small text-fg">{t('capture.findit.error')}</p>
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className={buttonClass('outline', 'mt-2')}>
              <RotateCcw aria-hidden className="size-4" />
              {t('capture.findit.retry')}
            </button>
          </div>
        )}
        {state.kind === 'ready' && places.length === 0 && <p className="mt-4 text-body text-fg">{t('capture.findit.empty')}</p>}
        {places.map((p) => (
          <section key={p.place.placeId} className="mt-5" aria-label={placeName(p.place, lang)} data-testid="findit-place" data-place={p.place.placeId}>
            <h3 className="text-body font-semibold text-fg">{placeName(p.place, lang)}</h3>
            {p.confirmed > 0 && (
              <p className="mt-0.5 text-caption text-muted" data-testid="findit-progress">
                {t('capture.findit.progress', { n: p.confirmed, place: placeName(p.place, lang, 'in') })}
              </p>
            )}
            <ul className="mt-2 flex flex-col gap-3">
              {p.items.map((w) => (
                <li key={w.recordId} className="flex flex-col gap-2" data-testid="findit-item" data-rid={w.recordId}>
                  <WorkCard work={w} lang={lang} headingLevel="h3" />
                  <p className="text-caption text-muted">{t('capture.findit.somewhere', { place: placeName(p.place, lang, 'of') })}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <Link href={capturePath(w.recordId, true)} className={buttonClass('primary', 'no-underline')} data-testid="findit-know">
                      <MapPinPlus aria-hidden className="size-5" />
                      {t('capture.findit.know')}
                    </Link>
                    <Link href={capturePath(w.recordId)} className={buttonClass('outline', 'no-underline')} data-testid="findit-photo">
                      <Camera aria-hidden className="size-5" />
                      {t('capture.findit.photo')}
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {state.kind === 'ready' && <p className="mt-6 text-caption text-muted">{t('capture.findit.privacy')}</p>}
      </div>
    </div>
  );
}
