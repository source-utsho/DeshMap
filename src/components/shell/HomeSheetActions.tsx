'use client';

// The few interactive parts of the map route's sheet; the rest of it is rendered on the server.

import { List, LocateFixed } from 'lucide-react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { useHome } from './home-context';

/** The two ways to one's own place: "near me", and the place picker (which needs no location). */
export function HomeCtas() {
  const { t } = useI18n();
  const home = useHome();
  return (
    <div className="flex flex-wrap gap-2" data-testid="home-ctas">
      <Button onClick={home.nearMe} busy={home.locating} icon={<LocateFixed aria-hidden className="size-5" />} className="flex-1 basis-40 px-4 whitespace-nowrap" data-testid="cta-near-me">
        {t('map.home.cta.nearMe')}
      </Button>
      <Button variant="outline" onClick={home.openPicker} icon={<List aria-hidden className="size-5" />} className="flex-1 basis-40 px-4 whitespace-nowrap" data-testid="cta-pick">
        {t('map.home.cta.pick')}
      </Button>
    </div>
  );
}
