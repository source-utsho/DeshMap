'use client';

import { Check } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { STAGE_ICONS, WORK_TYPE_ICONS } from '@/components/ui/icons';
import type { FeedFilters } from '@/lib/data/filters';
import { stageVar } from '@/lib/design/tokens';
import { formatFiscalYear, formatTaka } from '@/lib/format';
import { STAGE_KEYS, WORK_TYPES, stageLabel, workTypeLabel, type StageKey, type WorkType } from '@/lib/i18n';
import { fiscalYearSteps, fyFromPositions, fyPositions, valueFromPositions, valuePositions, VALUE_STEPS } from '@/lib/map/filter-steps';
import { METRICS, type Metric } from '@/lib/map/metric';
import { MapDialog } from './MapDialog';
import { RangeSlider } from './RangeSlider';
import { LiveSettings } from '@/components/live/LiveSettings';

export interface FilterPanelProps {
  open: boolean;
  onClose: () => void;
  filters: FeedFilters;
  metric: Metric;
  onMetric: (metric: Metric) => void;
  /** New filters, after the visitor has paused (the map and the feed follow together). */
  onApply: (filters: FeedFilters) => void;
  /** The page with the new filters is on its way. */
  pending: boolean;
}

/** How long the panel waits after the last touch before the map and the feed follow. */
const SETTLE_MS = 450;

function Toggle({ pressed, onClick, children, testId }: { pressed: boolean; onClick: () => void; children: React.ReactNode; testId?: string }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      data-testid={testId}
      className={cn(
        'pressable inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-small',
        pressed ? 'border-accent bg-accent-soft font-medium text-fg' : 'border-line bg-surface text-fg hover:bg-surface-2',
      )}
    >
      {children}
      {pressed && <Check aria-hidden className="size-4 flex-none text-accent" />}
    </button>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5 border-b border-line px-4 py-4 last:border-b-0">
      <div>
        <h3 className="text-body font-semibold text-fg">{title}</h3>
        {note && <p className="text-small text-muted">{note}</p>}
      </div>
      {children}
    </section>
  );
}

/**
 * Layers and filters (docs/SPEC.md §1): what the shading measures, and which works the map and the
 * feed show — stage, type, fiscal year, value. Everything goes into the URL; the map is never rebuilt.
 */
export function FilterPanel({ open, onClose, filters, metric, onMetric, onApply, pending }: FilterPanelProps) {
  const { lang, t } = useI18n();
  const [draft, setDraft] = useState<FeedFilters>(filters);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const years = useMemo(() => fiscalYearSteps(), []);

  // The URL is the truth: when it changes from elsewhere (back button), the panel follows. Compared
  // by value: every server render sends an equal object anew.
  const filtersKey = JSON.stringify(filters);
  const [seen, setSeen] = useState(filtersKey);
  if (seen !== filtersKey) {
    setSeen(filtersKey);
    setDraft(filters);
  }
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const change = (next: FeedFilters, at = SETTLE_MS) => {
    setDraft(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => onApply(next), at);
  };

  const toggle = <K extends 'stages' | 'workTypes'>(key: K, value: K extends 'stages' ? StageKey : WorkType) => {
    const list = (draft[key] ?? []) as string[];
    const next = list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
    change({ ...draft, [key]: next.length ? next : undefined });
  };

  const fy = fyPositions(draft, years);
  const value = valuePositions(draft);
  const lastValue = VALUE_STEPS.length - 1;
  const fyText = (i: number) => formatFiscalYear(years[i], lang);
  const valueText = (i: number) => (i === 0 ? t('map.filters.value.noMin') : i === lastValue ? t('map.filters.value.noMax') : formatTaka(VALUE_STEPS[i], lang));
  const fySummary = fy[0] === 0 && fy[1] === years.length - 1 ? t('map.filters.fy.all') : fy[0] === fy[1] ? fyText(fy[0]) : t('map.filters.fy.range', { from: fyText(fy[0]), to: fyText(fy[1]) });
  const valueSummary =
    value[0] === 0 && value[1] === lastValue
      ? t('map.filters.value.any')
      : value[0] === 0
        ? t('map.filters.value.atMost', { to: valueText(value[1]) })
        : value[1] === lastValue
          ? t('map.filters.value.atLeast', { from: valueText(value[0]) })
          : t('map.filters.value.range', { from: valueText(value[0]), to: valueText(value[1]) });

  return (
    <MapDialog
      open={open}
      onClose={onClose}
      title={t('map.filters.title')}
      closeLabel={t('map.filters.close')}
      testId="filter-panel"
      footer={
        <>
          <Button variant="ghost" onClick={() => change({}, 0)} className="px-3 whitespace-nowrap" data-testid="filters-clear">
            {t('map.filters.clear')}
          </Button>
          <span className="flex-1" />
          <Button onClick={onClose} busy={pending} className="whitespace-nowrap" data-testid="filters-done">
            {t('map.filters.done')}
          </Button>
        </>
      }
    >
      <p className="px-4 pt-3 text-small text-muted">{t('map.filters.note')}</p>

      <Section title={t('map.filters.metric')}>
        <div role="radiogroup" aria-label={t('map.filters.metric')} className="grid grid-cols-3 gap-1 rounded-2xl bg-surface-2 p-1">
          {METRICS.map((m) => (
            <label
              key={m}
              className={cn(
                'flex min-h-11 cursor-pointer items-center justify-center rounded-xl px-2 text-center text-small leading-5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent',
                metric === m ? 'bg-surface font-semibold text-fg shadow-float' : 'text-muted hover:text-fg',
              )}
            >
              <input type="radio" name="dm-metric" value={m} checked={metric === m} onChange={() => onMetric(m)} className="sr-only" data-autofocus={metric === m ? '' : undefined} />
              {t(`map.metric.${m}`)}
            </label>
          ))}
        </div>
        {metric === 'per_person' && <p className="text-small text-muted">{t('map.metric.per_person.note')}</p>}
      </Section>

      <Section title={t('map.filters.stage')} note={draft.stages?.length ? undefined : t('map.filters.stage.default')}>
        <div className="flex flex-wrap gap-2">
          {STAGE_KEYS.map((stage) => {
            const Icon = STAGE_ICONS[stage];
            return (
              <Toggle key={stage} pressed={draft.stages?.includes(stage) ?? false} onClick={() => toggle('stages', stage)} testId={`filter-stage-${stage}`}>
                <Icon aria-hidden className="size-4 flex-none" style={{ color: stageVar(stage) }} />
                {stageLabel(stage, lang)}
              </Toggle>
            );
          })}
        </div>
      </Section>

      <Section title={t('map.filters.type')} note={draft.workTypes?.length ? undefined : t('map.filters.type.default')}>
        <div className="flex flex-wrap gap-2">
          {WORK_TYPES.map((type) => {
            const Icon = WORK_TYPE_ICONS[type];
            return (
              <Toggle key={type} pressed={draft.workTypes?.includes(type) ?? false} onClick={() => toggle('workTypes', type)} testId={`filter-type-${type}`}>
                <Icon aria-hidden className="size-4 flex-none text-muted" />
                {workTypeLabel(type, lang)}
              </Toggle>
            );
          })}
        </div>
      </Section>

      <Section title={t('map.filters.fy')}>
        <p className="num text-body font-medium text-fg" aria-live="polite">
          {fySummary}
        </p>
        <RangeSlider
          count={years.length}
          value={fy}
          onChange={(pos) => change({ ...draft, fyFrom: undefined, fyTo: undefined, ...fyFromPositions(pos, years) })}
          labelLow={t('map.filters.fy.from')}
          labelHigh={t('map.filters.fy.to')}
          valueText={fyText}
          testId="filter-fy"
        />
        <div className="num flex justify-between text-caption text-muted" aria-hidden>
          <span>{fyText(0)}</span>
          <span>{fyText(years.length - 1)}</span>
        </div>
      </Section>

      <Section title={t('map.filters.value')}>
        <p className="num text-body font-medium text-fg" aria-live="polite">
          {valueSummary}
        </p>
        <RangeSlider
          count={VALUE_STEPS.length}
          value={value}
          onChange={(pos) => change({ ...draft, minTaka: undefined, maxTaka: undefined, ...valueFromPositions(pos) })}
          labelLow={t('map.filters.value.min')}
          labelHigh={t('map.filters.value.max')}
          valueText={valueText}
          testId="filter-value"
        />
      </Section>
      <LiveSettings />
      {pending && (
        <p role="status" className="sr-only">
          {t('map.filters.applying')}
        </p>
      )}
    </MapDialog>
  );
}
