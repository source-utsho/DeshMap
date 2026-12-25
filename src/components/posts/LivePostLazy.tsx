'use client';

// LivePost in the feed. The feed is on `/`, whose first JavaScript has no room for the heart and the menu
// (docs/DESIGN.md "Performance budget"), and many a feed holds no post: the code of the two comes with the
// first post that is drawn. Until it is there, and where it does not come, the post itself is
// (PlainPost.tsx), and nothing moves when they do.

import { useEffect, useSyncExternalStore, type ComponentType } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { again } from '@/components/ui/lazy-part';
import type { LivePostProps } from './LivePost';
import { PlainPost } from './PlainPost';

let part: { Post: ComponentType<LivePostProps> } | null = null;
let asked = false;
const lookers = new Set<() => void>();
const look = (tell: () => void) => {
  lookers.add(tell);
  return () => void lookers.delete(tell);
};

/** Fetches it, once for all posts. When it does not come, the next post that is drawn asks again, or the connection that is back. */
function ask(): void {
  if (part || asked) return;
  asked = true;
  again(() => import('./LivePost')).then(
    (m) => {
      part = { Post: m.LivePost };
      for (const tell of lookers) tell();
    },
    () => {
      asked = false;
      window.addEventListener('online', ask, { once: true });
    },
  );
}

export function LivePostLazy(props: Omit<LivePostProps, 'here' | 'whole'>) {
  const { lang, t } = useI18n();
  const live = useSyncExternalStore(
    look,
    () => part,
    () => null,
  );
  useEffect(ask, []);
  return live ? <live.Post {...props} /> : <PlainPost post={props.post} lang={lang} t={t} note={props.note} />;
}
