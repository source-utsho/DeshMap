'use client';

// How wide the feed reaches (SPEC A8): the union (only when the map is on one), the upazila (the
// default), the district or the whole country. One choice at a time, as radio buttons; the row
// wraps on a narrow phone rather than scrolling sideways. The Following chip sits at its end.

import type { ReactNode } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { cn } from '@/components/ui/cn';
import type { Reach } from '@/lib/now/rules';

export const chipClass = (on: boolean) =>
  cn(
    'pressable inline-flex min-h-11 items-center gap-1.5 rounded-full border px-2.5 text-small whitespace-nowrap',
    on ? 'border-accent bg-accent-soft font-medium text-fg' : 'border-line bg-surface text-fg hover:bg-surface-2',
  );

export function ReachRow({ options, value, onChange, children }: { options: readonly Reach[]; value: Reach | null; onChange: (reach: Reach) => void; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="radiogroup" aria-label={t('now.reach.label')} className="flex flex-wrap gap-2" data-testid="reach-row">
        {options.map((reach) => {
          const on = reach === value;
          return (
            <button key={reach} type="button" role="radio" aria-checked={on} onClick={() => onChange(reach)} className={chipClass(on)} data-reach={reach}>
              {t(`now.reach.${reach}`)}
            </button>
          );
        })}
      </div>
      {children}
    </div>
  );
}
