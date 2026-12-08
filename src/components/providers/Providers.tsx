'use client';

import { ToastProvider } from '@/components/ui/Toast';
import type { Lang } from '@/lib/i18n';
import { I18nProvider } from './I18nProvider';

/** Everything client components need from the request: the language, and somewhere to show a toast. */
export function Providers({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return (
    <I18nProvider lang={lang}>
      <ToastProvider>{children}</ToastProvider>
    </I18nProvider>
  );
}
