import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { Fragment } from 'react';
import { cn } from './cn';

export interface PlaceCrumb {
  name: string;
  /** Omitted for the place being shown (the last crumb). */
  href?: string;
}

export interface PlaceBreadcrumbProps {
  places: PlaceCrumb[];
  /** Accessible name of the trail, e.g. "এলাকা" / "Place". */
  label: string;
  className?: string;
}

/** Division › district › upazila › union. Wraps instead of truncating: place names are the point. */
export function PlaceBreadcrumb({ places, label, className }: PlaceBreadcrumbProps) {
  return (
    <nav aria-label={label} className={cn('text-small text-muted', className)}>
      <ol className="flex flex-wrap items-center gap-x-1 gap-y-0.5">
        {places.map((place, i) => {
          const last = i === places.length - 1;
          return (
            <Fragment key={`${i}-${place.name}`}>
              <li>
                {place.href && !last ? (
                  // 22px of text, 44px to the finger: the pseudo-element extends the target without moving the line.
                  <Link
                    href={place.href}
                    className="relative rounded px-0.5 text-muted no-underline after:absolute after:-inset-x-1 after:-inset-y-[11px] after:content-[''] hover:text-accent hover:underline"
                  >
                    {place.name}
                  </Link>
                ) : (
                  <span aria-current={last ? 'page' : undefined} className={cn('px-0.5', last && 'font-medium text-fg')}>
                    {place.name}
                  </span>
                )}
              </li>
              {!last && (
                <li aria-hidden className="flex items-center">
                  <ChevronRight className="size-3.5 opacity-60" />
                </li>
              )}
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
