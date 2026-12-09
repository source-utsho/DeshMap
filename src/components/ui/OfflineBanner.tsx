'use client';

import { WifiOff } from 'lucide-react';
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { hasServiceWorker, subscribeServiceWorker } from '@/lib/offline/register';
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
 * `saved`: whether the page is served from what this device saved (otherwise it only says "no internet").
 */
export function OfflineBannerView({ className, saved = true }: { className?: string; saved?: boolean }) {
  const { t } = useI18n();
  return (
    <div
      role="status"
      data-testid="offline-banner"
      className={cn('flex items-center justify-center gap-2 bg-fg px-4 py-1.5 text-center text-caption text-bg', className)}
    >
      <WifiOff aria-hidden className="size-4 flex-none" />
      {t(saved ? 'offline.banner' : 'offline.bannerNoCopy')}
    </div>
  );
}

/**
 * "Offline — showing saved information" (docs/SPEC.md §11). Renders nothing while online. While
 * shown it publishes its height on <html>, and the controls under it keep clear (globals.css).
 */
export function OfflineBanner({ className }: { className?: string }) {
  const offline = useOffline();
  const saved = useSavedCopy();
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
      <OfflineBannerView saved={saved} />
    </div>
  );
}
