import { cn } from './cn';

/** A grey block the size of what is coming. Skeletons mirror the final layout; there are no page spinners. */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn('dm-skeleton block', className)} />;
}

/** The skeleton of a work card: same paddings and line heights as <WorkCard/>, so nothing shifts when it arrives. */
export function WorkCardSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn('relative overflow-hidden rounded-card border border-line bg-surface py-3.5 pr-4 pl-5', className)}>
      <span className="absolute inset-y-0 left-0 w-[3px] bg-line" />
      <Skeleton className="mt-1 h-[1.125rem] w-11/12" />
      <Skeleton className="mt-2 h-[1.125rem] w-7/12" />
      <div className="mt-3 flex items-center gap-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-7 w-36 rounded-full" />
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <Skeleton className="h-7 w-28" />
        <Skeleton className="h-7 w-24 rounded-full" />
      </div>
      <Skeleton className="mt-3.5 h-4 w-8/12" />
    </div>
  );
}
