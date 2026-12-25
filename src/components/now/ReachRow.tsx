'use client';

// How wide the feed reaches (SPEC A8): the union (only when the map is on one), the upazila (the
// default), the district or the whole country. One choice at a time, as radio buttons; the row
// wraps on a narrow phone rather than scrolling sideways. At its end sit the chips that are on or off by
// themselves: Following, and People's posts (step 3, C25).

import type { ReactNode } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { cn } from '@/components/ui/cn';
import type { Reach } from '@/lib/now/rules';

export const chipClass = (on: boolean) =>
  cn(
    'pressable inline-flex min-h-11 items-center gap-1.5 rounded-full border px-2.5 text-small whitespace-nowrap',
    on ? 'border-accent bg-accent-soft font-medium text-fg' : 'border-line bg-surface text-fg hover:bg-surface-2',
  );

/** A chip that is on or off, whatever the others are. */
export function OnOffChip({ on, onChange, children, testId }: { on: boolean; onChange: (on: boolean) => void; children: ReactNode; testId: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={() => onChange(!on)} className={chipClass(on)} data-testid={testId}>
      {children}
    </button>
  );
}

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
