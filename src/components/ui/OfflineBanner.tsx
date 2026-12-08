'use client';

import { WifiOff } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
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

/** The look of the notice, separate from the connection check so the styleguide can show it. */
export function OfflineBannerView({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <div
      role="status"
      data-testid="offline-banner"
      className={cn('flex items-center justify-center gap-2 bg-fg px-4 py-1.5 text-caption text-bg', className)}
    >
      <WifiOff aria-hidden className="size-4 flex-none" />
      {t('offline.banner')}
    </div>
  );
}

/** "Offline — showing saved information" (docs/SPEC.md §11). Renders nothing while online. */
export function OfflineBanner({ className }: { className?: string }) {
  const offline = useOffline();
  if (!offline) return null;
  return <OfflineBannerView className={className} />;
}
