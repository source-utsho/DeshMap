// The story's frame while its parts are drawn: the same boxes as StoryViewer, so nothing jumps
// when they arrive (docs/DESIGN.md "Components": skeletons mirror the final layout).

import { Skeleton } from '@/components/ui/Skeleton';

export function StorySkeleton() {
  return (
    <div className="dm-story" aria-busy="true" data-testid="story-loading" data-story-skeleton="">
      <span aria-hidden className="dm-story-bar bg-line" />
      <div className="dm-story-top">
        <div className="dm-story-marks" aria-hidden>
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} />
          ))}
        </div>
        <Skeleton className="mt-3 h-4 w-32" />
      </div>
      <div className="dm-story-stage">
        <div className="dm-story-part flex flex-col gap-3">
          <Skeleton className="h-7 w-40 rounded-full" />
          <Skeleton className="h-8 w-11/12" />
          <Skeleton className="h-8 w-8/12" />
          <Skeleton className="h-4 w-48" />
          <Skeleton className="aspect-[8/5] w-full rounded-card" />
        </div>
      </div>
      <div className="dm-story-foot">
        <div className="flex justify-between">
          <Skeleton className="h-11 w-24 rounded-full" />
          <Skeleton className="h-11 w-24 rounded-full" />
        </div>
        <Skeleton className="h-11 w-full rounded-full" />
      </div>
    </div>
  );
}
