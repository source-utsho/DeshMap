import type { Metadata } from 'next';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { buttonClass } from '@/components/ui/Button';
import { Mark } from '@/components/ui/Mark';
import { getT } from '@/lib/i18n/server';

// Its own title ("পাতাটি পাওয়া যায়নি · দেশম্যাপ"), not the home's, and never indexed.
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t('common.notFound.title'), robots: { index: false } };
}

/**
 * A page that is not there: say so, and offer the two useful next steps — a search (a mistyped
 * tender or work number is the usual way here; review round 1, 9 Dec 2026) and the map.
 */
export default async function NotFound() {
  const { t } = await getT();
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
      <Mark className="size-12" />
      <h1 className="mt-2 text-page font-bold text-fg">{t('common.notFound.title')}</h1>
      <p className="text-body text-muted">{t('common.notFound.body')}</p>
      <form action="/search" method="get" role="search" className="mt-3 flex w-full items-center gap-2" data-testid="not-found-search">
        <label className="min-w-0 flex-1">
          <span className="sr-only">{t('common.notFound.search')}</span>
          <input
            type="search"
            name="q"
            required
            placeholder={t('search.placeholder')}
            className="h-12 w-full rounded-full border border-line bg-surface px-4 text-body text-fg placeholder:text-muted"
          />
        </label>
        <button type="submit" className={buttonClass('outline', 'h-12 w-12 px-0')} aria-label={t('common.notFound.searchButton')}>
          <Search aria-hidden className="size-5" />
        </button>
      </form>
      <Link href="/" className={buttonClass('primary', 'mt-2 no-underline')}>
        {t('common.notFound.home')}
      </Link>
    </main>
  );
}
