// The end of a list that goes no further (`ended`), alike in the live feed and in the server's copy. The
// country's list ends after five pages, and on most days the record alone fills them: with people's posts
// on, the line leads to their own list (`children`, the button), which goes further back.

import type { ReactNode } from 'react';
import type { Translator } from '@/lib/i18n';

export function EndedLine({ t, posts, children }: { t: Translator; posts?: boolean; children: ReactNode }) {
  const line = (
    <p className="text-small text-muted" data-testid="now-ended">
      {t(posts ? 'now.posts.ended' : 'now.ended')}
    </p>
  );
  if (!posts) return line;
  return (
    <div className="flex flex-col items-start gap-2">
      {line}
      {children}
    </div>
  );
}
