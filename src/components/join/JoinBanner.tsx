'use client';

// A Join line on a server page (/following): the line and its button, gone in the frame the sheet
// closes signed in, so the page does not jump when its refresh arrives a moment later (C17 item 2).

import { useState } from 'react';
import { JoinButton } from './JoinButton';

export function JoinBanner({ lead, label, className, testId }: { lead: string; label: string; className?: string; testId?: string }) {
  const [joined, setJoined] = useState(false);
  if (joined) return null;
  return (
    <div className={className} data-testid={testId}>
      <p className="min-w-0 flex-1 text-small text-fg">{lead}</p>
      <JoinButton label={label} className="flex-none px-4" onJoined={() => setJoined(true)} />
    </div>
  );
}
