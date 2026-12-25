'use client';

import { Fragment, type ReactNode } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { cn } from '@/components/ui/cn';
import { EmptyState } from '@/components/ui/EmptyState';
import { hasFilters } from '@/lib/data/filter-params';
import type { PlaceFeed } from '@/lib/data/types';
import { FeedSection } from './FeedSection';

/**
 * A place's whole feed: its sections in the order of docs/SPEC.md §2, then the works known only
 * at a coarser level. The feed is a complete alternative to the map (docs/SPEC.md §11).
 *
 * `between` stands under the first list of works (the posts in the map's sheet). That list then grows
 * on "Show more" alone: by itself it would push what stands under it away, screen after screen.
 */
export function FeedSections({ feed, between, className }: { feed: PlaceFeed; between?: ReactNode; className?: string }) {
  const { t } = useI18n();
  const first = feed.sections.findIndex((s) => s.items.length > 0);
  const parent = feed.sections.find((s) => s.key === 'also_parent')?.place ?? null;
  return (
    <div className={cn('flex flex-col gap-8', className)} data-testid="feed" data-place={feed.place.placeId}>
      {feed.sections.map((section, i) => (
        <Fragment key={section.key}>
          <FeedSection placeId={feed.place.placeId} section={section} filters={feed.filters} fiscalYear={feed.fiscalYear} parent={parent} auto={!between || i !== first} />
          {i === first && between}
        </Fragment>
      ))}
      {first < 0 && <EmptyState title={hasFilters(feed.filters) ? t('feed.empty.filtered') : t('feed.empty.nothing')} />}
      {first < 0 && between}
    </div>
  );
}
