'use client';

// SLOT — owner: the search session. The props are final (docs/ARCHITECTURE.md "Slots").
//
// The search overlay opened from the map's search pill (HomeShell): full screen on a phone, a
// panel dropping from the pill on a wide screen. Instant results while typing (SearchPanel.tsx,
// /api/search), recent searches kept on the device, and every key a keyboard user expects:
// arrows move through the results, Enter opens one (or the /search page, or straight to the work
// a tender number names), Escape and the phone's back button close it.
//
// Phonetic keyboards (Avro, Gboard's Bangla) compose a word before they hand it over: while they
// compose, Enter and the arrows belong to the keyboard, not to this box.

import { ArrowLeft, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { IconButton } from '@/components/ui/Button';
import { partOr } from '@/components/ui/lazy-part';
import type { PanelHandle, Pick } from './SearchPanel';

export interface SearchOverlayProps {
  open: boolean;
  onClose: () => void;
  /** Text to start with (e.g. what was typed before the overlay opened). */
  initialQuery?: string;
  /**
   * Called when a place is chosen, so the map can select it and fly there instead of navigating.
   * Without it, choosing a place opens its page.
   */
  onPlaceSelect?: (place: { placeId: string; slug: string }) => void;
}

// The results panel is loaded on its own, after the map has drawn: the map route's first load
// carries only this box.
const loadPanel = () => import('./SearchPanel');
// Code that cannot be fetched (offline, never saved) leaves the results out with a toast, and the
// overlay closes, instead of taking the map down (src/components/ui/lazy-part.tsx).
const SearchPanel = lazy(() => partOr(() => loadPanel().then((m) => m.default))().then((C) => ({ default: C })));

/** Our history entry: the phone's back button closes the overlay instead of leaving the map. */
const HISTORY_MARK = 'deshmapSearch';

export function SearchOverlay(props: SearchOverlayProps) {
  // Fetch the panel's code once the page is idle, so opening the overlay never waits for it.
  useEffect(() => {
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const preload = () => void loadPanel().catch(() => {});
    if (idle) idle(preload, { timeout: 4000 });
    else window.setTimeout(preload, 2000);
  }, []);
  // Mounted only while open, so every opening starts fresh.
  return props.open ? <OpenOverlay {...props} /> : null;
}

function isComposing(e: KeyboardEvent): boolean {
  // keyCode 229: a key the input method is still working on (older Android keyboards report only this).
  return e.nativeEvent.isComposing || e.keyCode === 229;
}

function OpenOverlay({ onClose, initialQuery = '', onPlaceSelect }: SearchOverlayProps) {
  const { t } = useI18n();
  const router = useRouter();
  const [q, setQ] = useState(initialQuery);
  const [activeId, setActiveId] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const panel = useRef<PanelHandle>(null);
  const ownEntry = useRef(false);
  const closeRef = useRef(onClose);
  const placeSelectRef = useRef(onPlaceSelect);
  /** A place chosen while our history entry was still there: handed to the map once it is gone. */
  const pendingPlace = useRef<{ placeId: string; slug: string } | null>(null);
  const titleId = useId();
  const listboxId = `search-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  useEffect(() => {
    closeRef.current = onClose;
    placeSelectRef.current = onPlaceSelect;
  }, [onClose, onPlaceSelect]);

  // One history entry while open (not two under React's double-run in development).
  useEffect(() => {
    if (window.history.state?.[HISTORY_MARK] !== true) window.history.pushState({ [HISTORY_MARK]: true }, '');
    ownEntry.current = true;
    const onPop = () => {
      ownEntry.current = false;
      const place = pendingPlace.current;
      pendingPlace.current = null;
      closeRef.current();
      if (place) placeSelectRef.current?.(place);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    input.current?.focus();
  }, []);

  const close = useCallback(() => {
    if (ownEntry.current) {
      ownEntry.current = false;
      // The popstate that follows closes the overlay.
      window.history.back();
    } else {
      onClose();
    }
  }, [onClose]);

  const navigate = useCallback(
    (href: string, _pick?: Pick, place?: { placeId: string; slug: string }) => {
      if (place && onPlaceSelect) {
        if (ownEntry.current) {
          // Our entry goes first, and the map is told once it has gone (onPop): stepping back after
          // the map's own navigation had started would undo it, and leave Back nowhere to go.
          pendingPlace.current = place;
          window.history.back();
        } else {
          onPlaceSelect(place);
          onClose();
        }
        return;
      }
      // Our entry gives way to the page: back from it returns to the map, not to a closed overlay.
      if (ownEntry.current) {
        ownEntry.current = false;
        router.replace(href);
      } else {
        router.push(href);
      }
      onClose();
    },
    [onClose, onPlaceSelect, router],
  );

  const submit = useCallback(() => {
    const text = q.trim();
    if (!text) return;
    // The panel keeps the recent searches (its code, not this box's, carries that part).
    panel.current?.remember(text);
    navigate(panel.current?.direct() ?? `/search?q=${encodeURIComponent(text)}`);
  }, [navigate, q]);

  const onInputKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (isComposing(e)) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (panel.current?.move(e.key === 'ArrowDown' ? 1 : -1)) e.preventDefault();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!panel.current?.enter()) submit();
    }
  };

  // Escape closes; Tab goes round the overlay's own controls (it is modal).
  const onDialogKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (isComposing(e)) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== 'Tab' || !dialog.current) return;
    const focusable = [...dialog.current.querySelectorAll<HTMLElement>('a[href]:not([tabindex="-1"]), button:not([disabled]), input, [tabindex]:not([tabindex="-1"])')].filter((el) => el.offsetParent !== null);
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="search-overlay"
      onKeyDown={onDialogKey}
      // On a wide screen the map shows dimmed around the panel; a press outside it closes.
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className="fixed inset-0 z-50 flex flex-col bg-bg lg:bg-black/30"
    >
      <div className="flex min-h-0 flex-1 flex-col bg-bg lg:absolute lg:top-4 lg:left-[calc(var(--panel-width,26.25rem)+1rem)] lg:max-h-[calc(100dvh-2rem)] lg:w-[34rem] lg:flex-none lg:overflow-hidden lg:rounded-[1.5rem] lg:shadow-float">
        <h2 id={titleId} className="sr-only">
          {t('search.title')}
        </h2>
        <form
          role="search"
          action="/search"
          className="flex flex-none items-center gap-1 border-b border-line py-2 pr-3 pl-1 pt-[calc(0.5rem+env(safe-area-inset-top,0px))] lg:pt-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <IconButton label={t('search.back')} onClick={close} data-testid="search-close">
            <ArrowLeft aria-hidden className="size-5" />
          </IconButton>
          <label className="flex h-12 min-w-0 flex-1 items-center rounded-full bg-surface-2 pr-1 pl-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
            <span className="sr-only">{t('search.label')}</span>
            <input
              ref={input}
              type="search"
              name="q"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={onInputKey}
              placeholder={t('search.placeholder')}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="search"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={activeId !== null || q.trim().length >= 2}
              aria-controls={listboxId}
              aria-activedescendant={activeId ?? undefined}
              className="h-full min-w-0 flex-1 bg-transparent text-body text-fg outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
              data-testid="search-input"
            />
            {q && (
              <button
                type="button"
                aria-label={t('search.clear')}
                title={t('search.clear')}
                onClick={() => {
                  setQ('');
                  input.current?.focus();
                }}
                className="pressable inline-flex size-10 flex-none items-center justify-center rounded-full text-muted hover:bg-surface hover:text-fg"
                data-testid="search-clear"
              >
                <X aria-hidden className="size-5" />
              </button>
            )}
          </label>
        </form>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain lg:max-h-[min(42rem,calc(100dvh-7rem))]">
          <Suspense fallback={null}>
            <SearchPanel
              query={q}
              listboxId={listboxId}
              handle={panel}
              onActiveChange={setActiveId}
              onNavigate={navigate}
              onUseQuery={(text) => {
                setQ(text);
                input.current?.focus();
              }}
              onFocusInput={() => input.current?.focus()}
            />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
