'use client';

import { WifiOff } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { formatAgo } from '@/lib/format';
import { hasServiceWorker, subscribeServiceWorker } from '@/lib/offline/sw-state';
import { useMinuteClock, useSavedAt } from '@/lib/offline/saved';
import { cn } from './cn';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/** True while the browser reports no connection. Always false on the server. */
export function useOffline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => !navigator.onLine,
    () => false,
  );
}

/** True while the service worker looks after this page, so what it shows has been saved. */
export function useSavedCopy(): boolean {
  return useSyncExternalStore(subscribeServiceWorker, hasServiceWorker, () => false);
}

/** CSS variable with the banner's height, so the floating controls and toasts move down under it. */
const HEIGHT_VAR = '--offline-banner-height';

/**
 * The look of the notice, separate from the connection check so the styleguide can show it.
 * `saved`: whether the page is served from what this device saved (otherwise it only says "no
 * internet"); `savedAt`: when that copy was saved, so the notice says how old it is.
 */
export function OfflineBannerView({ className, saved = true, savedAt, now }: { className?: string; saved?: boolean; savedAt?: string | null; now?: number }) {
  const { lang, t } = useI18n();
  return (
    <div
      role="status"
      data-testid="offline-banner"
      data-saved-at={savedAt ?? undefined}
      className={cn('flex items-center justify-center gap-2 bg-fg px-4 py-1.5 text-center text-caption text-bg', className)}
    >
      <WifiOff aria-hidden className="size-4 flex-none" />
      {savedAt ? t('offline.bannerSaved', { when: formatAgo(savedAt, lang, now) }) : t(saved ? 'offline.banner' : 'offline.bannerNoCopy')}
    </div>
  );
}

/**
 * "Offline — showing information saved 3 hours ago" (docs/SPEC.md §11). Renders nothing while
 * online. It says only what is true: how old the saved copy on screen is, or, for a page this
 * device has no copy of, just that there is no internet. While shown it publishes its height on
 * <html>, and the controls under it keep clear (globals.css).
 */
export function OfflineBanner({ className }: { className?: string }) {
  const offline = useOffline();
  const savedAt = useSavedAt(offline, usePathname());
  const now = useMinuteClock(offline);
  const box = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = box.current;
    const root = document.documentElement;
    if (!offline || !el) return;
    const publish = () => root.style.setProperty(HEIGHT_VAR, `${el.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty(HEIGHT_VAR);
    };
  }, [offline]);

  if (!offline) return null;
  return (
    <div ref={box} className={cn('dm-offline', className)}>
      <OfflineBannerView saved={false} savedAt={savedAt} now={now} />
    </div>
  );
}
