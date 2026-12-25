// What stands where a post was that its author has deleted, or that was gone already. Seen only: the
// list says it aloud in a status line of its own, which is always there.

import { Check } from 'lucide-react';

export function GoneLine({ how, words }: { how: 'done' | 'gone'; words: string }) {
  return (
    <li aria-hidden className="flex items-center gap-2 rounded-card border border-dashed border-line px-4 py-3 text-small text-muted" data-testid="post-gone-line">
      {how === 'done' && <Check className="size-4 flex-none text-accent" />}
      {words}
    </li>
  );
}
