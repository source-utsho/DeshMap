'use client';

// "Is this the site?" (docs/LOCATE.md method 8, docs/DESIGN.md "Capture and Find it"): three 44 px
// answers, yes / no / not sure, as one radio group. Only the answer is ever sent (with the site's
// key); the phone's position is never part of it. Used by the contribute page and the capture flow.
// The ARIA radio pattern: one tab stop (the chosen answer, else the first), arrow keys move and choose.

import { Check, CircleHelp, X } from 'lucide-react';
import { useId, useRef } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { cn } from '@/components/ui/cn';
import { CONFIRM_ANSWERS, type ConfirmAnswer } from '@/lib/contrib/confirm';

const ICONS = { yes: Check, no: X, not_sure: CircleHelp } as const;

export interface SiteConfirmProps {
  value: ConfirmAnswer | null;
  onChange: (answer: ConfirmAnswer | null) => void;
  /** Words under the question (which site, what to look at). */
  note?: string;
  className?: string;
}

export function SiteConfirm({ value, onChange, note, className }: SiteConfirmProps) {
  const { t } = useI18n();
  const id = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const focusable = value ? CONFIRM_ANSWERS.indexOf(value) : 0;
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = (i + d + CONFIRM_ANSWERS.length) % CONFIRM_ANSWERS.length;
    onChange(CONFIRM_ANSWERS[next]);
    buttons.current[next]?.focus();
  };
  return (
    <div className={cn('rounded-card border border-line bg-surface p-4', className)} data-testid="site-confirm">
      <p id={`${id}-q`} className="text-body font-semibold text-fg">
        {t('contrib.confirm.question')}
      </p>
      {note && <p className="mt-1 text-small text-muted">{note}</p>}
      <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-labelledby={`${id}-q`}>
        {CONFIRM_ANSWERS.map((answer, i) => {
          const Icon = ICONS[answer];
          const on = value === answer;
          return (
            <button
              key={answer}
              ref={(el) => {
                buttons.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={i === focusable ? 0 : -1}
              onKeyDown={(e) => onKey(e, i)}
              onClick={() => onChange(on ? null : answer)}
              data-testid={`confirm-${answer}`}
              className={cn(
                'pressable flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-2xl border px-1 py-2 text-small leading-tight font-medium',
                on ? 'border-accent bg-accent-soft text-fg shadow-[inset_0_0_0_1px_var(--accent)]' : 'border-line bg-surface text-fg hover:bg-surface-2',
              )}
            >
              <Icon aria-hidden className={cn('size-5', on ? 'text-accent' : 'text-muted')} />
              {t(`contrib.confirm.${answer}`)}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-caption text-muted">{t('contrib.confirm.note')}</p>
    </div>
  );
}
