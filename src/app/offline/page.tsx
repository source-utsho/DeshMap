import type { Metadata } from 'next';
import { SavedPages } from '@/components/offline/SavedPages';
import { buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { Mark } from '@/components/ui/Mark';
import { LANGS } from '@/lib/i18n';
import { t } from '@/lib/i18n/messages';
import { getT } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t: tr } = await getT();
  return { title: tr('offline.page.title'), robots: { index: false, follow: false } };
}

/**
 * What the service worker (public/sw.js) shows offline for a page that was never saved. It is
 * saved once, when the worker installs, and the language may change after that — so it says
 * everything in both languages. Plain links, so it works even if no script loads.
 */
export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-8 px-6 py-10 text-center">
      <Mark className="size-12" />
      {LANGS.map((lang) => (
        <section
          key={lang}
          lang={lang === 'bn' ? 'bn-BD' : 'en-BD'}
          className={cn('flex flex-col items-center gap-2', lang !== 'bn' && 'w-full border-t border-line pt-8')}
        >
          {lang === 'bn' ? (
            <h1 className="text-page font-bold text-fg">{t(lang, 'offline.page.title')}</h1>
          ) : (
            <h2 className="text-title font-semibold text-fg">{t(lang, 'offline.page.title')}</h2>
          )}
          <p className="text-body text-muted">{t(lang, 'offline.page.body')}</p>
          <div className="mt-2 flex flex-wrap justify-center gap-3">
            {/* An empty href is the address that was asked for: the worker tries the network again. */}
            <a href="" className={buttonClass(lang === 'bn' ? 'primary' : 'outline', 'no-underline')} data-testid={`offline-retry-${lang}`}>
              {t(lang, 'common.action.retry')}
            </a>
            {/* A full page load on purpose: offline, the router's soft navigation has nothing to fetch. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className={buttonClass('ghost', 'no-underline')}>
              {t(lang, 'offline.page.home')}
            </a>
          </div>
        </section>
      ))}
      <SavedPages />
    </main>
  );
}
