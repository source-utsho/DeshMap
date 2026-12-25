'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useI18n } from '@/components/providers/I18nProvider';
import { cn } from '@/components/ui/cn';
import { EmptyState } from '@/components/ui/EmptyState';
import type { FeedSection as FeedSectionData, PlaceRef } from '@/lib/data/types';
import { placePath } from '@/lib/ids';
import { homeHref } from '@/lib/map/home-link';
import type { FeedFilters } from '@/lib/data/filters';
import { formatCount, formatFiscalYear } from '@/lib/format';
import { placeName, type Translator } from '@/lib/i18n';
import { WorkList } from './WorkList';

export interface FeedSectionProps {
  /** Whose feed: the place the sections belong to. */
  placeId: string;
  section: FeedSectionData;
  filters?: FeedFilters;
  /** The fiscal year "planned this year" means ("2026-27"), from the feed. */
  fiscalYear: string;
  /** The place above (a union's upazila): where an empty "open tenders" sends the visitor next. */
  parent?: PlaceRef | null;
  /** Its list grows as it is scrolled (default), or only on "Show more". */
  auto?: boolean;
  className?: string;
}

function sectionTitle(section: FeedSectionData, t: Translator, lang: 'bn' | 'en'): string {
  if (section.key === 'also_parent' || section.key === 'also_district') {
    return section.place ? t('feed.section.coarser', { place: placeName(section.place, lang, 'of') }) : t('feed.section.works');
  }
  return t(`feed.section.${section.key}`);
}

function sectionNote(section: FeedSectionData, t: Translator, lang: 'bn' | 'en', fiscalYear: string): string | null {
  switch (section.key) {
    case 'tender_open':
      return section.items.length > 1 ? t('feed.note.tender_open') : null;
    case 'planned_this_year':
      return t('feed.note.planned_this_year', { year: formatFiscalYear(fiscalYear, lang) });
    case 'completion_unpublished':
      return t('feed.note.completion_unpublished');
    case 'also_parent':
    case 'also_district':
      return section.place ? t('feed.note.coarser', { place: placeName(section.place, lang) }) : null;
    case 'unplaced':
      return t('feed.note.unplaced');
    default:
      return null;
  }
}

/**
 * One section of a place's feed (docs/SPEC.md §2): its heading with how many works it holds, a
 * line saying what it is where that is not obvious, the first cards (server-rendered) and the rest
 * on scroll. "Also somewhere in …" sections look quieter: they are context, not this place's own.
 */
export function FeedSection({ placeId, section, filters, fiscalYear, parent, auto, className }: FeedSectionProps) {
  const { lang, t } = useI18n();
  const onMap = usePathname() === '/';
  const id = `feed-${section.key}`;
  const title = sectionTitle(section, t, lang);
  const note = sectionNote(section, t, lang, fiscalYear);
  const coarser = section.key === 'also_parent' || section.key === 'also_district' || section.key === 'unplaced';

  return (
    <section aria-labelledby={id} data-section={section.key} className={cn('flex scroll-mt-20 flex-col gap-3', coarser && 'border-t border-line pt-5', className)}>
      <header className="flex flex-col gap-0.5">
        <h2 id={id} className={cn('flex flex-wrap items-baseline gap-x-2 font-semibold text-fg', coarser ? 'text-body' : 'text-title')}>
          <span>{title}</span>
          {section.total !== null && section.total > 0 && (
            <span className="num text-small font-normal text-muted">
              {formatCount(section.total, lang)}
              {section.totalCapped && '+'}
            </span>
          )}
        </h2>
        {/* The open tenders' sort rule waits for the sheet's full stop on a phone (globals.css). */}
        {note && (
          <p className="text-small text-muted" data-sort-note={section.key === 'tender_open' || undefined}>
            {note}
          </p>
        )}
      </header>

      {section.items.length === 0 ? (
        // An empty state says what to do next (docs/DESIGN.md "Components"; review round 2): the
        // open tenders of the place above, on the map or on its page.
        <EmptyState
          title={t('feed.empty.noOpenTenders')}
          className="py-5"
          action={
            parent ? (
              <Link
                href={onMap ? homeHref({ place: parent.placeId, filters }) : `${placePath(parent)}#feed-tender_open`}
                scroll={!onMap}
                className="inline-flex min-h-11 items-center gap-1 text-small font-medium text-accent underline underline-offset-2"
                data-testid="empty-see-parent"
              >
                {t('feed.empty.seeParentTenders', { place: placeName(parent, lang, 'in') })}
                <ChevronRight aria-hidden className="size-4" />
              </Link>
            ) : undefined
          }
        />
      ) : (
        <WorkList
          source={{ kind: 'place', placeId, section: section.key, filters }}
          initial={section.items}
          nextCursor={section.nextCursor}
          auto={auto}
        />
      )}
    </section>
  );
}
