'use client';

// "What does the photo show?" (docs/DESIGN.md "Capture and Find it"): one large tap right after the
// shutter — road, bridge or culvert, drain, building, something else. Optional; a second tap clears
// it. It narrows the works the flow lists (src/lib/contrib/photo-shows.ts) and goes with the photo
// set for moderators only. The ARIA radio pattern of SiteConfirm: one tab stop, arrow keys move.

import { Bridge, Building2, Droplets, Route, Shapes, type LucideIcon } from 'lucide-react';
import { useId, useRef } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { cn } from '@/components/ui/cn';
import { PHOTO_SHOWS, type PhotoShows } from '@/lib/contrib/photo-shows';

// The work-type drawings of the map (src/components/ui/icons.tsx), so the tap and the pins agree.
const ICONS: Record<PhotoShows, LucideIcon> = { road: Route, bridge_culvert: Bridge, drain: Droplets, building: Building2, other: Shapes };

export function PhotoShowsTap({ value, onChange }: { value: PhotoShows | null; onChange: (v: PhotoShows | null) => void }) {
  const { t } = useI18n();
  const id = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const focusable = value ? PHOTO_SHOWS.indexOf(value) : 0;
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = (i + d + PHOTO_SHOWS.length) % PHOTO_SHOWS.length;
    onChange(PHOTO_SHOWS[next]);
    buttons.current[next]?.focus();
  };
  return (
    <section aria-labelledby={`${id}-q`} data-testid="photo-shows">
      <h2 id={`${id}-q`} className="text-body font-semibold text-fg">
        {t('capture.shows.title')}
      </h2>
      <p className="mt-0.5 text-caption text-muted">{t('capture.shows.note')}</p>
      <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby={`${id}-q`}>
        {PHOTO_SHOWS.map((kind, i) => {
          const Icon = ICONS[kind];
          const on = value === kind;
          return (
            <button
              key={kind}
              ref={(el) => {
                buttons.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={i === focusable ? 0 : -1}
              onKeyDown={(e) => onKey(e, i)}
              onClick={() => onChange(on ? null : kind)}
              data-testid={`shows-${kind}`}
              className={cn(
                'pressable flex min-h-14 items-center gap-2.5 rounded-2xl border px-3 py-2 text-left text-body leading-tight font-medium',
                // "Something else" takes the whole last row, so the five sit in an even grid.
                kind === 'other' && 'col-span-2',
                on ? 'border-accent bg-accent-soft text-fg shadow-[inset_0_0_0_1px_var(--accent)]' : 'border-line bg-surface text-fg hover:bg-surface-2',
              )}
            >
              <Icon aria-hidden className={cn('size-6 flex-none', on ? 'text-accent' : 'text-muted')} />
              {t(`capture.shows.${kind}`)}
            </button>
          );
        })}
      </div>
    </section>
  );
}
