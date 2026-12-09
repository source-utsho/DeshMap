import { cn } from '@/components/ui/cn';
import { Skeleton, WorkCardSkeleton } from '@/components/ui/Skeleton';

/** A section heading and its first cards, the size they will be: nothing moves when the feed arrives. */
export function FeedSectionSkeleton({ cards = 3, className }: { cards?: number; className?: string }) {
  return (
    <div aria-hidden className={cn('flex flex-col gap-3', className)}>
      <div className="flex flex-col gap-1.5">
        <Skeleton className="h-6 w-44" />
        <Skeleton className="h-4 w-64 max-w-full" />
      </div>
      {Array.from({ length: cards }, (_, i) => (
        <WorkCardSkeleton key={i} />
      ))}
    </div>
  );
}

/** The feed while it loads: two sections. For a `loading.tsx` or a Suspense fallback. */
export function FeedSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden data-testid="feed-skeleton" className={cn('flex flex-col gap-8', className)}>
      <FeedSectionSkeleton cards={2} />
      <FeedSectionSkeleton cards={3} />
    </div>
  );
}
