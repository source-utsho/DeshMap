// The line above the feed for whoever could join (network step 2, C6). Drawn alike by the live pane
// (FeedPane, with the button that works) and by the server's copy of it (NowFirst): the list under it stays
// where it is when the one takes over from the other. No higher than its button, so that a second
// item is on the first screen.

import type { ReactNode } from 'react';

export function JoinLine({ lead, children }: { lead: string; children: ReactNode }) {
  return (
    <div className="flex-none border-b border-line bg-surface" data-testid="feed-join" data-needs-script="">
      <div className="mx-auto flex max-w-[60rem] items-center gap-3 px-4 py-1">
        <p className="min-w-0 flex-1 text-caption text-pretty text-fg">{lead}</p>
        {children}
      </div>
    </div>
  );
}
