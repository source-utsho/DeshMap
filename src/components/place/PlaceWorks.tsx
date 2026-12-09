import { X } from 'lucide-react';
import Link from 'next/link';
import { FeedSections } from '@/components/feed/FeedSections';
import { hasFilters, type FeedFilters, type PlaceFeed } from '@/lib/data';
import { formatFiscalYear, formatTaka } from '@/lib/format';
import { stageLabel, workTypeLabel, type Lang, type Translator } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';

/** The filters in words: "কাজ শেষ, রাস্তা, ২০১৮-১৯ অর্থবছর". */
export function describeFilters(filters: FeedFilters, lang: Lang, t: Translator): string {
  const parts: string[] = [];
  if (filters.stages?.length) parts.push(filters.stages.map((s) => stageLabel(s, lang)).join(', '));
  if (filters.workTypes?.length) parts.push(filters.workTypes.map((w) => workTypeLabel(w, lang)).join(', '));
  if (filters.fyFrom) {
    const years = filters.fyTo && filters.fyTo !== filters.fyFrom ? `${formatFiscalYear(filters.fyFrom, lang)}–${formatFiscalYear(filters.fyTo, lang)}` : formatFiscalYear(filters.fyFrom, lang);
    parts.push(t('place.filter.year', { year: years }));
  }
  if (filters.minTaka !== undefined || filters.maxTaka !== undefined) {
    parts.push(`${filters.minTaka !== undefined ? formatTaka(filters.minTaka, lang) : ''}–${filters.maxTaka !== undefined ? formatTaka(filters.maxTaka, lang) : ''}`);
  }
  return parts.join(' · ');
}

/**
 * The place's works (the shared feed, docs/SPEC.md §2), last on the page because the lists grow as
 * they are scrolled. When the URL filters them (a stage, type or year chosen above), a line says so
 * and leads back to all works.
 */
export async function PlaceWorks({ feed, base }: { feed: PlaceFeed; base: string }) {
  const { lang, t } = await getT();
  const filtered = hasFilters(feed.filters);
  return (
    <section id="works" aria-labelledby="works-h" className="flex scroll-mt-16 flex-col gap-5 border-t border-line pt-6" data-testid="place-works">
      <h2 id="works-h" className={filtered ? 'text-title font-semibold text-fg' : 'sr-only'}>
        {t('place.works.heading')}
      </h2>
      {filtered && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card bg-accent-soft px-4 py-3" data-testid="feed-filter">
          <p className="min-w-0 flex-1 text-small text-fg">{t('place.filter.showing', { what: describeFilters(feed.filters, lang, t) })}</p>
          <Link href={`${base}#works`} className="pressable inline-flex min-h-11 items-center gap-1.5 text-small font-medium" data-testid="feed-filter-clear">
            <X aria-hidden className="size-4" />
            {t('place.filter.clear')}
          </Link>
        </div>
      )}
      <FeedSections feed={feed} />
    </section>
  );
}
