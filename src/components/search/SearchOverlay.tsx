'use client';

// SLOT — owner: the search session (dev port 3244). The props are final; replace the body.
// Opened from the search pill on the map (HomeShell). TODO(search): instant results under 150 ms
// for prefixes, grouped by kind (places first), keyboard navigation, a tender id goes straight to
// the work, recent searches on the device. This stub submits to /search.

import { Search, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { IconButton } from '@/components/ui/Button';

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

export function SearchOverlay({ open, onClose, initialQuery = '' }: SearchOverlayProps) {
  const { t } = useI18n();
  const router = useRouter();
  const [q, setQ] = useState(initialQuery);
  const input = useRef<HTMLInputElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div role="dialog" aria-modal="true" aria-labelledby={titleId} data-testid="search-overlay" className="fixed inset-0 z-50 flex flex-col bg-bg">
      <h2 id={titleId} className="sr-only">
        {t('search.title')}
      </h2>
      <form
        role="search"
        className="flex items-center gap-2 border-b border-line px-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] pb-3"
        onSubmit={(e) => {
          e.preventDefault();
          const query = q.trim();
          if (query.length < 2) return;
          onClose();
          router.push(`/search?q=${encodeURIComponent(query)}`);
        }}
      >
        <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-full bg-surface-2 px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
          <Search aria-hidden className="size-5 flex-none text-muted" />
          <span className="sr-only">{t('search.label')}</span>
          <input
            ref={input}
            type="search"
            name="q"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('search.placeholder')}
            autoComplete="off"
            enterKeyHint="search"
            className="min-w-0 flex-1 bg-transparent text-body text-fg outline-none placeholder:text-muted"
            data-testid="search-input"
          />
        </label>
        <IconButton label={t('common.action.close')} onClick={onClose} data-testid="search-close">
          <X aria-hidden className="size-5" />
        </IconButton>
      </form>
      <p className="px-4 pt-4 text-small text-muted">{t('search.hint')}</p>
    </div>
  );
}
