'use client';

import { useEffect } from 'react';
import { OfflineSaver } from '@/components/offline/OfflineSaver';
import { ToastProvider } from '@/components/ui/Toast';
import type { Lang, MessageBundle } from '@/lib/i18n';
import { I18nProvider } from './I18nProvider';

/** Everything client components need from the request: the language, its words, and somewhere to show a toast. */
export function Providers({ lang, messages, children }: { lang: Lang; messages: MessageBundle; children: React.ReactNode }) {
  // Marks the moment the page answers taps and keys. The end-to-end tests wait for it: on a slow
  // connection the words arrive seconds before the script that makes the buttons work.
  // The service worker starts from here too, once, after the page has loaded (src/lib/offline).
  useEffect(() => {
    document.documentElement.dataset.hydrated = '';
    // Its code (and the install offer's) loads after the page has started: the map route's budget.
    void import('@/lib/offline/register').then((m) => m.registerServiceWorker()).catch(() => {});
  }, []);
  return (
    <I18nProvider lang={lang} messages={messages}>
      <ToastProvider>{children}</ToastProvider>
      <OfflineSaver />
    </I18nProvider>
  );
}
