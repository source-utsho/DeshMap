'use client';

// The card on the place "near me" chose. Its own chunk (HomeSheetLazy): it shows only after a
// visitor asks where they are, never on a first load (docs/DESIGN.md "Performance budget").

import { MapPin, ShieldCheck } from 'lucide-react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { placeName } from '@/lib/i18n';
import { useHome } from './home-context';

/**
 * On the place "near me" chose: the union the visitor seems to be in (one tap away), that the
 * position stayed on this device, and the way out when the guess is wrong. Two short lines, so the
 * works below start within the half-open sheet (review round 1, 9 Dec 2026).
 */
export function NearMeCard({ placeId }: { placeId: string }) {
  const { lang, t } = useI18n();
  const home = useHome();
  const found = home.nearMeFound;
  if (!found || found.placeId !== placeId) return null;
  const union = found.union;
  return (
    <div className="flex flex-col gap-1 rounded-card border border-line bg-surface px-3 py-2" data-testid="near-me-card">
      {union && (
        <p className="flex items-start gap-2 text-small text-fg" data-testid="near-union">
          <MapPin aria-hidden className="mt-0.5 size-4 flex-none text-river" />
          {/* In the boundary notice's words: "now" only when the live map was sure (src/components/live). */}
          <span>{t(union.sure ? 'live.card.in' : 'map.nearMe.union', { place: placeName(union, lang, 'in') })}</span>
        </p>
      )}
      {found.approximate && <p className="text-small text-muted">{t('map.nearMe.approximate')}</p>}
      <div className="-ml-1 flex flex-wrap items-center gap-x-3">
        {union && (
          <Button variant="soft" className="min-h-11 px-3 text-small" onClick={() => home.selectPlace({ placeId: union.placeId, tier: union.tier, nameBn: union.nameBn, nameEn: union.nameEn }, { stop: 'half' })} data-testid="near-union-show">
            {t('map.nearMe.unionShow')}
          </Button>
        )}
        <button type="button" className="pressable tap inline-flex items-center rounded-full px-2 text-small font-medium text-accent underline underline-offset-2" onClick={home.openPicker} data-testid="near-me-wrong">
          {t('map.nearMe.wrong')}
        </button>
      </div>
      <p className="flex items-start gap-2 text-caption text-muted">
        <ShieldCheck aria-hidden className="mt-px size-4 flex-none text-accent" />
        <span>{t('map.nearMe.private')}</span>
      </p>
    </div>
  );
}
