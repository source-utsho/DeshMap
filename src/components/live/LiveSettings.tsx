'use client';

// In the layers panel (src/components/map/FilterPanel.tsx): the live map's one setting, the light
// vibration at a boundary (docs/DESIGN.md "Live map"). Shown only where the phone can vibrate.

import { useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { buzzWanted, canBuzz, setBuzzWanted } from './buzz';

export function LiveSettings() {
  const { t } = useI18n();
  const [able] = useState(canBuzz);
  const [on, setOn] = useState(buzzWanted);
  if (!able) return null;
  return (
    <section className="flex flex-col gap-2.5 border-b border-line px-4 py-4 last:border-b-0" data-testid="live-settings">
      <h3 className="text-body font-semibold text-fg">{t('live.settings.title')}</h3>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-body text-fg">
        <input
          type="checkbox"
          role="switch"
          checked={on}
          onChange={(e) => {
            setOn(e.target.checked);
            setBuzzWanted(e.target.checked);
          }}
          className="size-5 flex-none accent-(--accent)"
          data-testid="live-buzz"
        />
        <span>{t('live.settings.buzz')}</span>
      </label>
    </section>
  );
}
