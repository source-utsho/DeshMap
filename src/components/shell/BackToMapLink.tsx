'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { cn } from '@/components/ui/cn';
import { Mark } from '@/components/ui/Mark';
import { mapReturnHref, markMapReturn } from '@/lib/map/map-return';

/**
 * "Back to the map" in the frame of every page: to the page's own place, else to the map as the
 * visitor left it in this visit (with the sheet where it stood), else the last place they looked
 * at (review round 1, 9 Dec 2026: the link always went to the country view).
 */
export function BackToMapLink({ placeId, label, tight = false }: { placeId: string | null; label: string; /** More stands beside it than a phone may have room for: the mark and the words stand there whole, or for a screen reader alone. */ tight?: boolean }) {
  const router = useRouter();
  // Without scripts (and for "open in a new tab") the page's own place or the country; a press
  // reads the device's memory at that moment.
  const href = placeId ? `/?place=${encodeURIComponent(placeId)}` : '/';
  return (
    <Link
      href={href}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        markMapReturn();
        router.push(mapReturnHref(placeId));
      }}
      className={cn('pressable tap -ml-2 inline-flex items-center gap-2 rounded-full text-small font-medium text-fg no-underline hover:bg-surface-2', tight ? 'mr-auto min-w-[max(44px,2.25rem)] px-2' : 'pr-3 pl-2')}
      data-testid="back-to-map"
    >
      {tight ? (
        // What has no room goes to a second line, out of sight: never half a word, never half the mark.
        <span className="flex h-7 min-w-0 flex-wrap items-center gap-x-2 overflow-hidden leading-7 whitespace-nowrap [&>*]:flex-none">
          <ArrowLeft aria-hidden className="h-7 w-5" />
          <Mark className="size-7" />
          <span>{label}</span>
        </span>
      ) : (
        <>
          <ArrowLeft aria-hidden className="size-5" />
          <Mark className="size-7" />
          <span>{label}</span>
        </>
      )}
    </Link>
  );
}
