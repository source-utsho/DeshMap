'use client';

import { useI18n } from '@/components/providers/I18nProvider';
import { cn } from '@/components/ui/cn';
import { EmptyState } from '@/components/ui/EmptyState';
import { hasFilters } from '@/lib/data/filter-params';
import type { PlaceFeed } from '@/lib/data/types';
import { FeedSection } from './FeedSection';

/**
 * A place's whole feed: its sections in the order of docs/SPEC.md §2, then the works known only
 * at a coarser level. The feed is a complete alternative to the map (docs/SPEC.md §11).
 */
export function FeedSections({ feed, className }: { feed: PlaceFeed; className?: string }) {
  const { t } = useI18n();
  const hasWorks = feed.sections.some((s) => s.items.length > 0);
  const parent = feed.sections.find((s) => s.key === 'also_parent')?.place ?? null;
  return (
    <div className={cn('flex flex-col gap-8', className)} data-testid="feed" data-place={feed.place.placeId}>
      {feed.sections.map((section) => (
        <FeedSection key={section.key} placeId={feed.place.placeId} section={section} filters={feed.filters} fiscalYear={feed.fiscalYear} parent={parent} />
      ))}
      {!hasWorks && <EmptyState title={hasFilters(feed.filters) ? t('feed.empty.filtered') : t('feed.empty.nothing')} />}
    </div>
  );
}
