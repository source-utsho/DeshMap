'use client';

// "Is this the site?" (docs/LOCATE.md method 8, docs/DESIGN.md "Capture and Find it"): three 44 px
// answers, yes / no / not sure, as one radio group. Only the answer is ever sent (with the site's
// key); the phone's position is never part of it. Used by the contribute page and the capture flow.

import { Check, CircleHelp, X } from 'lucide-react';
import { useId } from 'react';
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
  return (
    <fieldset className={cn('rounded-card border border-line bg-surface p-4', className)} data-testid="site-confirm">
      <legend className="sr-only">{t('contrib.confirm.question')}</legend>
      <p id={`${id}-q`} className="text-body font-semibold text-fg" aria-hidden>
        {t('contrib.confirm.question')}
      </p>
      {note && <p className="mt-1 text-small text-muted">{note}</p>}
      <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-labelledby={`${id}-q`}>
        {CONFIRM_ANSWERS.map((answer) => {
          const Icon = ICONS[answer];
          const on = value === answer;
          return (
            <button
              key={answer}
              type="button"
              role="radio"
              aria-checked={on}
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
    </fieldset>
  );
}
