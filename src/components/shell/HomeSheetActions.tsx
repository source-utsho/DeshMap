'use client';

// The few interactive parts of the map route's sheet; the rest of it is rendered on the server.

import { List, LocateFixed, MapPin } from 'lucide-react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { placeName } from '@/lib/i18n';
import { useHome } from './home-context';

/** The two ways to one's own place: "near me", and the place picker (which needs no location). */
export function HomeCtas() {
  const { t } = useI18n();
  const home = useHome();
  return (
    <div className="flex flex-wrap gap-2" data-testid="home-ctas">
      <Button onClick={home.nearMe} busy={home.locating} icon={<LocateFixed aria-hidden className="size-5" />} className="flex-1 basis-40" data-testid="cta-near-me">
        {t('map.home.cta.nearMe')}
      </Button>
      <Button variant="outline" onClick={home.openPicker} icon={<List aria-hidden className="size-5" />} className="flex-1 basis-40" data-testid="cta-pick">
        {t('map.home.cta.pick')}
      </Button>
    </div>
  );
}

/**
 * After "near me" chose an upazila: the union the visitor seems to be in, one tap away, and the way
 * out when the guess is wrong. Shown only on the sheet of the upazila that was chosen.
 */
export function NearUnionHint({ placeId }: { placeId: string }) {
  const { lang, t } = useI18n();
  const home = useHome();
  const union = home.nearUnion;
  if (!union || union.upazilaId !== placeId) return null;
  return (
    <div className="flex flex-col gap-2 rounded-card border border-line bg-surface px-4 py-3" data-testid="near-union">
      <p className="flex items-start gap-2 text-small text-fg">
        <MapPin aria-hidden className="mt-0.5 size-4 flex-none text-river" />
        <span>{t('map.nearMe.union', { place: placeName(union, lang, 'in') })}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="soft" className="min-h-11 px-4 text-small" onClick={() => home.selectPlace({ placeId: union.placeId, tier: union.tier, nameBn: union.nameBn, nameEn: union.nameEn }, { stop: 'half' })} data-testid="near-union-show">
          {t('map.nearMe.unionShow')}
        </Button>
        <Button variant="ghost" className="min-h-11 px-3 text-small" onClick={home.openPicker}>
          {t('map.nearMe.wrong')}
        </Button>
      </div>
    </div>
  );
}

/** "Not the right place?" for a place reached by "near me" without a union hint. */
export function PickAnother() {
  const { t } = useI18n();
  const home = useHome();
  return (
    <Button variant="ghost" className="min-h-11 px-3 text-small" onClick={home.openPicker}>
      {t('map.nearMe.wrong')}
    </Button>
  );
}
