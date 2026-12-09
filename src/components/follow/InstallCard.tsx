'use client';

// "Keep DeshMap on your phone": the browser's install offer where it has one (Android, desktop
// Chromium), the Home Screen steps on an iPhone. Nothing once installed, or where neither applies.

import { Smartphone } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { canInstall, promptInstall, subscribeInstall } from '@/lib/offline/install';
import { isStandalone } from '@/lib/push/client';

function iosBrowser(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

type Offer = 'none' | 'prompt' | 'ios';

function offer(): Offer {
  if (isStandalone()) return 'none';
  if (canInstall()) return 'prompt';
  return iosBrowser() ? 'ios' : 'none';
}

export function InstallCard() {
  const { t } = useI18n();
  const kind = useSyncExternalStore(subscribeInstall, offer, () => 'none' as Offer);
  if (kind === 'none') return null;
  return (
    <section aria-labelledby="install-h" data-testid="install-card" className="flex items-start gap-3 rounded-card border border-line bg-surface p-4">
      <span className="flex size-10 flex-none items-center justify-center rounded-full bg-surface-2 text-accent">
        <Smartphone aria-hidden className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="install-h" className="text-card font-semibold text-fg">
          {t('follow.install.title')}
        </h2>
        <p className="mt-1 text-small text-muted">{t('follow.install.body')}</p>
        {kind === 'prompt' ? (
          <Button variant="soft" className="mt-3" onClick={() => void promptInstall()}>
            {t('follow.install.button')}
          </Button>
        ) : (
          <p className="mt-2 text-small text-fg">{t('follow.install.ios')}</p>
        )}
      </div>
    </section>
  );
}
