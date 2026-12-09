'use client';

import { useId, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { cn } from '@/components/ui/cn';
import { MAX_REASON_LETTERS, REJECT_REASONS } from '@/lib/contrib/rules';

/**
 * The reasons moderators give most, one tap each (stored as their key, so the sender reads them in
 * their own language), or another typed out. Calls `onChange` with the key or the text ('' = none yet).
 */
export function ReasonPicker({ onChange, className }: { onChange: (reason: string) => void; className?: string }) {
  const { t } = useI18n();
  const id = useId();
  const [choice, setChoice] = useState<string>('');
  const [text, setText] = useState('');

  const pick = (value: string) => {
    setChoice(value);
    onChange(value === 'other' ? text.trim() : value);
  };

  return (
    <fieldset className={cn('flex flex-col gap-2', className)}>
      <legend className="text-small font-semibold text-fg">{t('admin.action.reason')}</legend>
      <p className="text-caption text-muted">{t('admin.action.reasonHint')}</p>
      <div className="flex flex-wrap gap-1.5">
        {[...REJECT_REASONS, 'other' as const].map((r) => (
          <label
            key={r}
            className={cn(
              'pressable inline-flex min-h-10 cursor-pointer items-center rounded-full border px-3 text-small',
              choice === r ? 'border-accent bg-accent-soft text-fg' : 'border-line bg-surface text-muted hover:text-fg',
            )}
            data-testid={`reason-${r}`}
          >
            <input type="radio" name={`${id}-reason`} value={r} checked={choice === r} onChange={() => pick(r)} className="sr-only" />
            {r === 'other' ? t('admin.action.reasonOther') : t(`contrib.reason.${r}`)}
          </label>
        ))}
      </div>
      {choice === 'other' && (
        <>
          <label htmlFor={`${id}-text`} className="sr-only">
            {t('admin.action.reasonText')}
          </label>
          <textarea
            id={`${id}-text`}
            rows={2}
            maxLength={MAX_REASON_LETTERS * 2}
            value={text}
            placeholder={t('admin.action.reasonText')}
            onChange={(e) => {
              setText(e.target.value);
              onChange(e.target.value.trim());
            }}
            className="rounded-2xl border border-line bg-surface px-4 py-2.5 text-small text-fg placeholder:text-muted focus:outline-2 focus:outline-offset-2 focus:outline-accent"
            data-testid="reason-text"
          />
        </>
      )}
    </fieldset>
  );
}
