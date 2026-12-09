'use client';

// Keeps the pages a person opens inside the app readable offline (docs/SPEC.md §11: "the last
// viewed place's feed and the works opened recently"). A page loaded the ordinary way passes
// through the service worker and is saved there; one reached by a link inside the app is drawn
// from data the router fetched, so its page is asked for once more, in the background, to be
// saved. Mounted once, by Providers.

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { savePage } from '@/lib/offline/saved';

export function OfflineSaver() {
  const pathname = usePathname();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      // The page load itself went through the worker (or, on a first visit, register.ts hands it over).
      first.current = false;
      return;
    }
    // After the new page's address and title have settled.
    const timer = setTimeout(() => savePage(), 1500);
    return () => clearTimeout(timer);
  }, [pathname]);
  return null;
}
