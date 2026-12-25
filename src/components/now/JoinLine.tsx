// The Join line of the feed, for whoever could join (network step 2, C6), drawn alike by the live pane
// (FeedPane, with the button that works) and by the server's copy of it (NowFirst), so that the list
// stays where it is when the one takes over from the other. As a bar above the feed it is no higher than
// it must be: a second item has to start on the first screen (step 1, A23). With people's posts on
// the chips take a second row, so in "Now" the line stands with "Pages to follow", as a card.

import type { ReactNode } from 'react';

export function JoinLine({ lead, bar, children }: { lead: string; bar?: boolean; children: ReactNode }) {
  if (!bar) {
    return (
      <div className="flex items-center gap-3 rounded-card border border-line bg-surface px-4 py-3" data-testid="feed-join" data-needs-script="">
        <p className="min-w-0 flex-1 text-small text-fg">{lead}</p>
        {children}
      </div>
    );
  }
  return (
    <div className="flex-none border-b border-line bg-surface" data-testid="feed-join" data-needs-script="">
      <div className="mx-auto flex max-w-[60rem] items-center gap-3 px-4 py-1">
        <p className="min-w-0 flex-1 text-caption text-fg">{lead}</p>
        {children}
      </div>
    </div>
  );
}
