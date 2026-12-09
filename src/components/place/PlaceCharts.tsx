import { ChartSection } from '@/components/charts/ChartSection';
import { RankedBars, type RankedItem } from '@/components/charts/RankedBars';
import { StageBreakdown } from '@/components/charts/StageBreakdown';
import { YearChart } from '@/components/charts/YearChart';
import { yearChartProps } from '@/components/charts/year-props';
import { WORK_TYPE_ICONS } from '@/components/ui/icons';
import type { StatRow } from '@/lib/data';
import { formatCount, formatTaka } from '@/lib/format';
import { isWorkType, workTypeLabel } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { stageCountsFromStats } from './rules';

/** The place's feed, filtered: `?stage=completed#works`. */
export function feedHref(base: string, param: 'stage' | 'type' | 'fy', value: string): string {
  return `${base}?${param}=${encodeURIComponent(value)}#works`;
}

/** Every work of the place by the stage it is at now; each stage opens the feed filtered by it. */
export async function PlaceStages({ rows, base }: { rows: StatRow[]; base: string }) {
  const { lang, t } = await getT();
  const counts = stageCountsFromStats(rows.map((r) => ({ key: r.key, n: r.n, nOverdue: r.nOverdue, nCompletionUnpublished: r.nCompletionUnpublished })));
  if (counts.length === 0) return null;
  const planned = rows.find((r) => r.key === 'planned');
  return (
    <ChartSection id="stages" title={t('place.stages.heading')} note={t('place.stages.note')}>
      <StageBreakdown rows={counts} lang={lang} hrefFor={(stage) => feedHref(base, 'stage', stage)} />
      {/* A plan years old with no tender (or a council line with no later news) is not coming work:
          said beside "Planned" (review rounds 1-2: Tentulia's "Planned 106" had no split). */}
      {planned && planned.nPlanStale > 0 && (
        <p className="num mt-2 text-small text-muted" data-testid="stages-stale">
          {t('place.stages.stale', { n: formatCount(planned.n, lang), stale: formatCount(planned.nPlanStale, lang) })}
        </p>
      )}
    </ChartSection>
  );
}

/** Value and number of works by fiscal year; a year opens the feed filtered by it. */
export async function PlaceYears({ rows, base, current, previous }: { rows: StatRow[]; base: string; current: string; previous: string | null }) {
  const { lang, t } = await getT();
  if (rows.length === 0) return null;
  const props = yearChartProps({
    rows: rows.map((r) => ({ fiscalYear: r.key, nWorks: r.n, taka: r.taka })),
    lang,
    t,
    current,
    unit: 'works',
    hrefFor: (fy) => feedHref(base, 'fy', fy),
  });
  return (
    <ChartSection id="years" title={t('place.years.heading')} note={t('place.years.note')}>
      <YearChart {...props} defaultKey={previous && props.bars.some((b) => b.key === previous) ? previous : undefined} />
    </ChartSection>
  );
}

const TYPES_SHOWN = 6;

/** Works by type, most first; each type opens the feed filtered by it. The long tail folds away. */
export async function PlaceTypes({ rows, base }: { rows: StatRow[]; base: string }) {
  const { lang, t } = await getT();
  const typed = rows.filter((r) => isWorkType(r.key) && r.n > 0).sort((a, b) => b.n - a.n);
  if (typed.length === 0) return null;
  const items: RankedItem[] = typed.map((r) => {
    const type = r.key as Parameters<typeof workTypeLabel>[0];
    const Icon = WORK_TYPE_ICONS[type];
    return {
      key: type,
      label: workTypeLabel(type, lang),
      href: feedHref(base, 'type', type),
      value: r.n,
      valueText: formatCount(r.n, lang),
      sub: formatTaka(r.taka, lang),
      icon: <Icon aria-hidden className="size-4" />,
    };
  });
  const max = items[0].value ?? 0;
  const rest = items.slice(TYPES_SHOWN);
  return (
    <ChartSection id="types" title={t('place.types.heading')} note={t('place.types.note')}>
      <div>
        <RankedBars items={items.slice(0, TYPES_SHOWN)} lang={lang} max={max} testId="type-bars" />
        {rest.length > 0 && (
          <details className="group">
            <summary className="tap inline-flex list-none items-center text-small font-medium text-accent [&::-webkit-details-marker]:hidden">
              {t('place.types.more', { n: rest.length })}
            </summary>
            <RankedBars items={rest} lang={lang} max={max} />
          </details>
        )}
      </div>
    </ChartSection>
  );
}
