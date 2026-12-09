'use client';

import { CircleCheck, CirclePause, FileX, Hourglass, MessageCircle, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useId } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { cn } from '@/components/ui/cn';
import { letterCount, MAX_REPORT_LETTERS, REPORT_CATEGORIES, type ReportCategory } from '@/lib/contrib/rules';

const CATEGORY_ICONS: Record<ReportCategory, LucideIcon> = {
  not_started: Hourglass,
  stopped: CirclePause,
  poor_quality: TriangleAlert,
  finished_well: CircleCheck,
  wrong_info: FileX,
  other: MessageCircle,
};

export interface ReportFieldsProps {
  category: ReportCategory | null;
  text: string;
  onCategory: (c: ReportCategory) => void;
  onText: (text: string) => void;
  /** Shown under the part that needs attention after a send was tried. */
  missing: 'category' | 'text' | null;
}

/**
 * A report: one category (docs/SPEC.md §8) and up to 500 letters, counted the way a reader counts
 * them. Typing past the limit is allowed (a pasted paragraph is not cut silently); the counter
 * turns and sending waits until it fits.
 */
export function ReportFields({ category, text, onCategory, onText, missing }: ReportFieldsProps) {
  const { t } = useI18n();
  const id = useId();
  const letters = letterCount(text.trim());
  const over = letters > MAX_REPORT_LETTERS;

  return (
    <div className="flex flex-col gap-5">
      <fieldset aria-describedby={missing === 'category' ? `${id}-cat-err` : undefined}>
        <legend className="text-body font-semibold text-fg">{t('contrib.report.category')}</legend>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {REPORT_CATEGORIES.map((c) => {
            const Icon = CATEGORY_ICONS[c];
            const selected = category === c;
            return (
              <label
                key={c}
                className={cn(
                  'pressable flex min-h-13 cursor-pointer items-center gap-3 rounded-2xl border px-3 py-2.5 text-body',
                  selected ? 'border-accent bg-accent-soft text-fg shadow-[inset_0_0_0_1px_var(--accent)]' : 'border-line bg-surface text-fg hover:border-muted/60',
                )}
                data-testid={`category-${c}`}
              >
                <input type="radio" name={`${id}-category`} value={c} checked={selected} onChange={() => onCategory(c)} className="sr-only" />
                <Icon aria-hidden className={cn('size-5 flex-none', selected ? 'text-accent' : 'text-muted')} />
                <span className="min-w-0 flex-1">{t(`contrib.cat.${c}`)}</span>
                <span aria-hidden className={cn('size-5 flex-none rounded-full border-2', selected ? 'border-accent bg-accent shadow-[inset_0_0_0_3px_var(--surface)]' : 'border-line')} />
              </label>
            );
          })}
        </div>
        {missing === 'category' && (
          <p id={`${id}-cat-err`} className="mt-2 text-small font-medium text-st-overdue">
            {t('contrib.report.needCategory')}
          </p>
        )}
      </fieldset>

      <div>
        <label htmlFor={`${id}-text`} className="text-body font-semibold text-fg">
          {t('contrib.report.text')}
        </label>
        <p id={`${id}-hint`} className="text-small text-muted">
          {t('contrib.report.textHint')}
        </p>
        <textarea
          id={`${id}-text`}
          value={text}
          onChange={(e) => onText(e.target.value)}
          rows={5}
          aria-describedby={`${id}-hint ${id}-count${missing === 'text' ? ` ${id}-text-err` : ''}`}
          aria-invalid={over || missing === 'text' || undefined}
          className={cn(
            'mt-2 block w-full resize-y rounded-2xl border bg-surface px-4 py-3 text-body text-fg placeholder:text-muted focus:outline-2 focus:outline-offset-2 focus:outline-accent',
            over ? 'border-st-overdue' : 'border-line',
          )}
          data-testid="report-text"
        />
        <div className="mt-1.5 flex items-start justify-between gap-3">
          <p className="text-small font-medium text-st-overdue" id={`${id}-text-err`}>
            {over ? t('contrib.report.tooLong', { max: MAX_REPORT_LETTERS }) : missing === 'text' ? t('contrib.report.needText') : ''}
          </p>
          <p id={`${id}-count`} className={cn('flex-none text-caption num', over ? 'font-semibold text-st-overdue' : 'text-muted')} aria-live="polite" data-testid="report-count">
            {t('contrib.report.count', { n: letters, max: MAX_REPORT_LETTERS })}
          </p>
        </div>
      </div>
    </div>
  );
}
