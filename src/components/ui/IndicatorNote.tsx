import { ChevronDown, Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { indicatorName, indicatorRule, uiWord, type IndicatorCode, type Lang } from '@/lib/i18n';
import { cn } from './cn';

export interface IndicatorNoteProps {
  code: IndicatorCode;
  lang: Lang;
  /** One factual sentence with the numbers behind it, e.g. "এই টেন্ডারে ১টি দর জমা পড়েছে।" */
  children: ReactNode;
  /** Link to the source record, always given where one exists (CLAUDE.md "Indicators are not accusations"). */
  source?: ReactNode;
  className?: string;
}

/**
 * A fact worth noticing, stated calmly: bordered, never red-filled, with how it is worked out one
 * tap away and the reminder that it is not a finding of wrongdoing (docs/SPEC.md §7).
 */
export function IndicatorNote({ code, lang, children, source, className }: IndicatorNoteProps) {
  return (
    <aside data-indicator={code} className={cn('rounded-card border border-line bg-surface p-4', className)}>
      <div className="flex gap-3">
        <Info aria-hidden className="mt-0.5 size-5 flex-none text-river" />
        <div className="min-w-0 flex-1">
          <h3 className="text-body font-semibold text-fg">{indicatorName(code, lang)}</h3>
          <p className="mt-0.5 text-small text-fg">{children}</p>
          <details className="group mt-2">
            <summary className="tap -my-2 inline-flex list-none items-center gap-1 text-small font-medium text-accent [&::-webkit-details-marker]:hidden">
              {uiWord('howWorkedOut', lang)}
              <ChevronDown aria-hidden className="size-4 transition-transform duration-150 group-open:rotate-180" />
            </summary>
            <div className="mt-1 flex flex-col gap-2 text-small text-muted">
              <p>{indicatorRule(code, lang)}</p>
              <p>{uiWord('indicatorDisclaimer', lang)}</p>
              {source && <p>{source}</p>}
            </div>
          </details>
        </div>
      </div>
    </aside>
  );
}
