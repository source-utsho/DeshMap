'use client';

// "My posts and comments" as code of its own: only a member's "My page" with posts on loads it, and the page
// is as light as before for everybody else (e2e/net2-me-budget.spec.ts). Drawn on the server like the
// rest of the page, so the list is in the HTML and nothing flashes empty while its code arrives.

import dynamic from 'next/dynamic';
import { useEffect, useReducer, useRef, useState, type ComponentType } from 'react';
import { again } from '@/components/ui/lazy-part';
import type { MyPosts as Own } from '@/lib/posts/types';

/**
 * When that code does not come: the list stays there to be read, as the server drew it, with a line that its
 * buttons do not work yet; the rest of the page works; and the code is asked for until it is there, after a
 * longer wait each time, and only while somebody is looking and there is a connection. A failure that is
 * thrown puts the error page in the place of all of it, "Sign out" too. On the way here from another page
 * nothing is drawn yet: loaded anew.
 */
function AsDrawn(props: Own) {
  const box = useRef<HTMLDivElement>(null);
  const [List, setList] = useState<ComponentType<Own> | null>(null);
  const [tries, later] = useReducer((n: number) => n + 1, 1);
  useEffect(() => {
    if (List) return;
    if (!box.current?.hasChildNodes()) return location.reload();
    box.current.dataset.asleep = ''; // By hand: React adds nothing to an element that it finds there.
    const timer = setTimeout(() => {
      if (document.hidden || !navigator.onLine) later();
      else import('./MyPosts').then((m) => setList(() => m.MyPosts), later);
    }, tries * 4_000);
    return () => clearTimeout(timer);
  }, [List, tries]);
  if (List) return <List {...props} />;
  // An empty text, and other content is no mistake: React leaves in the element what it finds there.
  return (
    <div ref={box} suppressHydrationWarning>
      {''}
    </div>
  );
}

export const MyPosts = dynamic(() => again(() => import('./MyPosts').then((m) => m.MyPosts)).catch(() => AsDrawn));
