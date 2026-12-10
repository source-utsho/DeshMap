import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import { toDigits } from '@/lib/format';
import type { Lang } from '@/lib/i18n';
import { barShare } from './scales';

export interface RankedItem {
  key: string;
  label: ReactNode;
  href?: string;
  /** The number the bar is drawn from; null draws no bar (said in `valueText`). */
  value: number | null;
  /** The number as printed, already formatted. */
  valueText: ReactNode;
  /** A second line: the other figure, a caveat. */
  sub?: ReactNode;
  icon?: ReactNode;
  /** Its rank, when ties share one (numbered lists); null for a row that is not ranked; default its position. */
  rank?: number | null;
}

export interface RankedBarsProps {
  items: RankedItem[];
  lang: Lang;
  /** Numbers the rows 1, 2, 3 … (for rankings). */
  numbered?: boolean;
  /** Draws against this maximum instead of the largest item (when the list is the top of a longer one). */
  max?: number;
  className?: string;
  testId?: string;
}

/**
 * Ranked horizontal bars, largest first, one hue (dataviz "part-to-whole: compare the parts"):
 * the name and its figure on one line, the bar under it on a quiet track, like the comparison
 * bar of the UI kit. The figure is printed, so the bar never has to be read on its own.
 */
export function RankedBars({ items, lang, numbered = false, max, className, testId }: RankedBarsProps) {
  const top = max ?? Math.max(0, ...items.map((i) => i.value ?? 0));
  return (
    <ol className={cn('flex flex-col', className)} data-testid={testId}>
      {items.map((item, index) => (
        <li key={item.key} className="flex flex-col gap-1.5 py-2.5" data-key={item.key}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="flex min-w-0 items-baseline gap-2">
              {numbered && <span className="num w-5 flex-none text-caption text-muted">{item.rank === null ? '' : toDigits(item.rank ?? index + 1, lang)}</span>}
              {item.icon && <span className="flex-none self-center text-muted">{item.icon}</span>}
              {item.href ? (
                // 22 px of text, 44 px to the finger: the pseudo-element extends the target without moving the line.
                <Link
                  href={item.href}
                  className="relative min-w-0 text-small font-medium break-words text-fg underline decoration-line decoration-1 underline-offset-4 after:absolute after:-inset-x-1 after:-inset-y-[11px] after:content-[''] hover:text-accent hover:decoration-accent"
                >
                  {item.label}
                </Link>
              ) : (
                <span className="min-w-0 text-small font-medium break-words text-fg">{item.label}</span>
              )}
            </span>
            <span className="num flex-none text-small font-semibold whitespace-nowrap text-fg">{item.valueText}</span>
          </div>
          <div aria-hidden className={cn('h-2 overflow-hidden rounded-full bg-surface-2', numbered && 'ml-7')}>
            <div className="h-full rounded-full bg-accent" style={{ width: `${barShare(item.value, top) * 100}%` }} />
          </div>
          {item.sub && <p className={cn('text-caption text-muted', numbered && 'ml-7')}>{item.sub}</p>}
        </li>
      ))}
    </ol>
  );
}
