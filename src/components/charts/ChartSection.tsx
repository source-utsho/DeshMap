import type { ReactNode } from 'react';
import { cn } from '@/components/ui/cn';

export interface ChartSectionProps {
  /** Anchor of the section (the page's jump links point here) and the base of its heading id. */
  id: string;
  title: ReactNode;
  /** One line saying what is counted and over which years. */
  note?: ReactNode;
  /** Caveats, under the figure. */
  footnote?: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * One block of figures on a place, firm or office page: a heading that says what the figure is,
 * a line on how it is counted, the figure, its caveats. Sections are divided by a hairline, not
 * boxed, so they read as pages of one atlas rather than as dashboard tiles.
 */
export function ChartSection({ id, title, note, footnote, children, className }: ChartSectionProps) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} data-section-id={id} className={cn('flex scroll-mt-20 flex-col gap-4 border-t border-line pt-6', className)}>
      <header className="flex flex-col gap-1">
        <h2 id={`${id}-h`} className="text-title font-semibold text-fg">
          {title}
        </h2>
        {note && <p className="text-small text-muted">{note}</p>}
      </header>
      {children}
      {footnote && <div className="flex flex-col gap-1 text-caption text-muted">{footnote}</div>}
    </section>
  );
}
