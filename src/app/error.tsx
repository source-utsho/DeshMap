'use client';

// What a page shows when something inside it fails to render (a server error, code that could not
// be fetched): DeshMap's own page in the visitor's language, with "try again" and the way back to
// the map, instead of Next's English default (review round 3, 9 Dec 2026). The root layout stays,
// so the language, theme and offline notice are the site's own.

import { useEffect, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';

// Written out rather than imported (buttonClass, Mark): this file is in every page's first load, and
// the bundler copies an imported module into its chunk (docs/DESIGN.md "Performance budget").
const ERROR_BUTTON = 'pressable tap inline-flex items-center justify-center rounded-full px-5 text-body font-medium';

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const { t } = useI18n();
  // Read once: the words say why it failed; "try again" reads the connection afresh.
  const [offline] = useState(() => typeof navigator !== 'undefined' && !navigator.onLine);
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-6 text-center" data-testid="error-page">
      <h1 className="text-page font-bold text-fg">{t('common.error.title')}</h1>
      <p className="text-body text-muted">{t(offline ? 'common.error.offline' : 'common.error.body')}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={() => retry()} className={`${ERROR_BUTTON} bg-accent text-on-accent`}>
          {t('common.error.retry')}
        </button>
        {/* A full page load on purpose: offline, the service worker answers it with the saved map. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className={`${ERROR_BUTTON} text-fg no-underline hover:bg-surface-2`}>
          {t('common.error.home')}
        </a>
      </div>
    </main>
  );
}
