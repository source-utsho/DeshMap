'use client';

// The address step (B3, B4): one field with the keyboard for it (a phone pad for the number, the
// email keyboard for an address), the main button right under it so the keyboard never hides it.
// The sheet checks the form lightly first; the server checks again and sends the code.

import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import type { Way } from './join-client';
import { Field } from './parts';

export function AddressStep({
  way,
  value,
  busy,
  error,
  other,
  onChange,
  onSend,
  onOther,
}: {
  way: Way;
  value: string;
  busy: boolean;
  error: string | null;
  /** The other way, offered when this one is stopped for the day or could not send. */
  other: Way | null;
  onChange: (value: string) => void;
  onSend: () => void;
  onOther: (way: Way) => void;
}) {
  const { t } = useI18n();
  const mobile = way === 'mobile';
  return (
    <form
      className="flex flex-col gap-4"
      data-testid="join-address"
      data-way={way}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSend();
      }}
    >
      <Field
        id="join-address-input"
        data-testid="join-address-input"
        label={t(mobile ? 'join.mobile.label' : 'join.email.label')}
        hint={t(mobile ? 'join.mobile.hint' : 'join.email.hint')}
        error={error}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoFocus
        enterKeyHint="send"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        {...(mobile ? { type: 'tel', inputMode: 'tel', autoComplete: 'tel', dir: 'ltr' } : { type: 'email', inputMode: 'email', autoComplete: 'email', dir: 'ltr' })}
      />
      <Button type="submit" busy={busy} className="w-full" data-testid="join-send">
        {t('join.send.button')}
      </Button>
      {other && (
        <Button type="button" variant="soft" className="w-full" data-testid="join-other-way" onClick={() => onOther(other)}>
          {t('join.send.try.other', { way: t(other === 'mobile' ? 'join.way.name.mobile' : 'join.way.name.email') })}
        </Button>
      )}
    </form>
  );
}
