'use client';

// The passkey offer (B8; card C7): shown once, to a new account, after the area step, and only in a
// browser that can make a passkey. The account is already made and signed in here, so "Not now" and
// closing the sheet both leave the person a member; the account page can add one later.

import { CircleCheck, KeyRound } from 'lucide-react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { placeName } from '@/lib/i18n';
import type { AreaChoice } from './area-client';
import { ErrorLine } from './parts';

/** The area the step before chose, and whether the server followed it (a full list of follows does not). */
export interface ChosenArea {
  place: AreaChoice;
  followed: boolean;
}

export function PasskeyOffer({
  area,
  busy,
  error,
  onAdd,
  onSkip,
}: {
  area: ChosenArea | null;
  busy: boolean;
  error: string | null;
  onAdd: () => void;
  onSkip: () => void;
}) {
  const { t, lang } = useI18n();
  return (
    <div className="flex flex-col gap-4" data-testid="join-passkey-offer">
      {area && (
        <p className="flex items-start gap-3 rounded-card bg-accent-soft p-3 text-small text-fg" data-testid="join-passkey-area">
          <CircleCheck aria-hidden className="mt-0.5 size-4 flex-none text-accent" />
          <span>{t(area.followed ? 'join.offer.area' : 'join.offer.area.full', { place: placeName(area.place, lang) })}</span>
        </p>
      )}
      <p className="text-body text-muted">{t('join.offer.lead')}</p>
      <ErrorLine text={error} />
      <div className="flex flex-col gap-2.5">
        <Button icon={<KeyRound aria-hidden className="size-5" />} busy={busy} onClick={onAdd} data-testid="join-passkey-add" className="w-full">
          {t('join.offer.add')}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={onSkip} data-testid="join-passkey-skip" className="w-full">
          {t('join.offer.skip')}
        </Button>
      </div>
      <p className="text-center text-small text-muted">{t('join.offer.later')}</p>
    </div>
  );
}
