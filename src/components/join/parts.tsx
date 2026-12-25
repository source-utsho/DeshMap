'use client';

// Small pieces every step of the join sheet uses: the labelled field (label above, big touch
// target, hint and answer line under it, tied to the input for screen readers) and the line an
// answer shows. Part of the sheet's chunk only.

import { useI18n } from '@/components/providers/I18nProvider';
import { cn } from '@/components/ui/cn';
import type { Line } from './join-client';

/** t() for a key held in a variable: lineFor() only returns keys of the join words (join-client.test.ts). */
export function useSay(): (line: Line) => string {
  const { t } = useI18n();
  const loose = t as unknown as (key: string, values?: Line['values']) => string;
  return (line) => loose(line.key, line.values);
}

export interface FieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  hint?: string;
  /** An answer that went wrong: shown under the field and read out at once. */
  error?: string | null;
  ref?: React.Ref<HTMLInputElement>;
}

export function Field({ id, label, hint, error, className, ...input }: FieldProps) {
  const described = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-small font-semibold text-fg">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={described}
        className={cn(
          // One ring when focused (C17 m12): the outline lies over the border, red while the answer is wrong.
          'h-12 w-full rounded-full border bg-surface px-5 text-body text-fg placeholder:text-muted focus:outline-2 focus:-outline-offset-1',
          error ? 'border-st-overdue focus:outline-st-overdue' : 'border-line focus:outline-accent',
          className,
        )}
        {...input}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-small text-muted">
          {hint}
        </p>
      )}
      <ErrorLine id={`${id}-error`} text={error} />
    </div>
  );
}

/**
 * An answer's line. Always in the page and laid out (empty when there is none), so a screen reader
 * hears each new one: a live region under `display: none` is not watched. Empty, it is taken out of
 * the flow instead (`absolute`), so it adds no gap to the column it sits in.
 */
export function ErrorLine({ id, text, className }: { id?: string; text?: string | null; className?: string }) {
  return (
    <p id={id} role="alert" data-testid={text ? 'join-error' : undefined} className={cn('text-small text-st-overdue empty:absolute', className)}>
      {text ?? ''}
    </p>
  );
}
