'use client';

// The join sheet as code of its own (B27): next/dynamic in a client module splits it into a chunk
// that is fetched only when the Join button is pressed (or its fragment is in the address). One
// loader is shared by the preload and the component, so pointer-down already starts the fetch.

import dynamic from 'next/dynamic';
import { partOr } from '@/components/ui/lazy-part';

const load = () => import('./JoinSheet');

export const JoinSheetLazy = dynamic(partOr(() => load().then((m) => m.JoinSheet)), { ssr: false });

export function preloadJoinSheet(): void {
  load().catch(() => {});
}
