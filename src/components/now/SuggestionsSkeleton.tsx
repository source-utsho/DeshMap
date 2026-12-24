// The room "Pages to follow" takes before its pages are here (Suggestions.tsx), and in the server's
// copy of the feed's first page (NowFirst.tsx). One height for the waiting row and the loaded row,
// in both languages, so the list under it never moves: the cards are a fixed height (a name of two
// lines and a reason of two lines fit), and the heading row is as tall as its "See all" button.
// No hooks: a server component draws it too.

import { Skeleton } from '@/components/ui/Skeleton';

/** A suggestion card's height: caption, two lines of name, two lines of reason, the Follow button. */
export const SUGGEST_CARD_HEIGHT = 'h-[11.875rem]';

export function SuggestionsSkeleton() {
  return (
    <div aria-hidden className="flex min-w-0 flex-col gap-1" data-testid="suggest-skeleton">
      <div className="flex min-h-11 items-center">
        <Skeleton className="h-6 w-40 rounded" />
      </div>
      <div className="-mx-4 flex gap-3 overflow-hidden px-4 pb-1">
        <Skeleton className={`${SUGGEST_CARD_HEIGHT} w-60 flex-none rounded-card`} />
        <Skeleton className={`${SUGGEST_CARD_HEIGHT} w-60 flex-none rounded-card`} />
      </div>
    </div>
  );
}
