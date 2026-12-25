'use client';

// The name step (B6, B13, B14): only a new account sees it, after its code was right. The server
// decides what a name may be (checkPublicName in src/lib/contrib/rules.ts: 2 to 40 letters, not DeshMap's own
// names); the sheet only stops an empty field.

import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { Field } from './parts';

export function NameStep({
  value,
  busy,
  error,
  again,
  onChange,
  onFinish,
  onStartAgain,
}: {
  value: string;
  busy: boolean;
  error: string | null;
  /** The proof ran out: offer to start again instead of another try. */
  again: boolean;
  onChange: (value: string) => void;
  onFinish: () => void;
  onStartAgain: () => void;
}) {
  const { t } = useI18n();
  return (
    <form
      className="flex flex-col gap-4"
      data-testid="join-name"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onFinish();
      }}
    >
      <Field
        id="join-name-input"
        data-testid="join-name-input"
        label={t('join.name.label')}
        hint={t('join.name.helper')}
        error={error}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoFocus
        autoComplete="nickname"
        enterKeyHint="done"
      />
      {again ? (
        <Button type="button" className="w-full" onClick={onStartAgain} data-testid="join-start-again">
          {t('join.start.again')}
        </Button>
      ) : (
        <Button type="submit" busy={busy} className="w-full" data-testid="join-finish">
          {t('join.name.button')}
        </Button>
      )}
    </form>
  );
}
