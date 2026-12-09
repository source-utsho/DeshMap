'use client';

import { useI18n } from '@/components/providers/I18nProvider';
import { cn } from '@/components/ui/cn';
import { rampColors } from '@/lib/map/choropleth';
import { legendEnds, legendRanges, type Legend } from '@/lib/map/legend';
import type { Metric } from '@/lib/map/metric';
import type { ZoomTier } from '@/lib/map/tiers';
import { useTheme } from '@/lib/theme/client';

export interface MapLegendProps {
  legend: Legend;
  metric: Metric;
  /** The tier the map shades at its zoom; null until the map is on screen. */
  tier: ZoomTier | null;
  /** Stages were chosen (the shading counts them instead of "works now"). */
  chosen: boolean;
  onOpen: () => void;
  className?: string;
}

/**
 * The key to the place shading (docs/DESIGN.md "Colour": "legend always visible"): what is counted,
 * by which tier, the ramp from least to most with its two ends, and the hatched "no data". A tap
 * opens the layers panel, where the metric is changed.
 */
export function MapLegend({ legend, metric, tier, chosen, onOpen, className }: MapLegendProps) {
  const { lang, t } = useI18n();
  const theme = useTheme();
  if (!tier) return null;
  const scale = legend.tiers[tier][metric];
  const ramp = rampColors(theme);
  const ends = legendEnds(scale, metric, lang);
  const ranges = legendRanges(scale, metric, lang);
  const title =
    metric === 'works' ? t(chosen ? 'map.legend.worksChosen' : 'map.legend.works') : metric === 'taka' ? t(chosen ? 'map.legend.takaChosen' : 'map.legend.taka') : t('map.legend.per_person');
  const noDataLabel = metric === 'per_person' ? t('map.legend.noPopulation') : t('map.legend.noData');

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${title}, ${t(`map.legend.by.${tier}`)}. ${ranges.map((r) => r.text).join(', ')}${scale.noData ? `, ${noDataLabel}` : ''}. ${t('map.legend.open')}`}
      data-testid="map-legend"
      data-tier={tier}
      data-metric={metric}
      className={cn('pressable flex max-w-[14.5rem] flex-col gap-1 rounded-2xl bg-surface/95 px-3 py-2 text-left shadow-float', className)}
    >
      <span className="text-caption leading-4 text-fg">
        <span className="font-semibold">{title}</span> <span className="text-muted">· {t(`map.legend.by.${tier}`)}</span>
      </span>
      {scale.classes.length > 0 ? (
        <span className="flex items-center gap-2">
          <span className="flex flex-col gap-0.5">
            <span className="flex h-2.5 overflow-hidden rounded-full" aria-hidden>
              {scale.classes.map((c) => (
                <span key={c.ramp} className="h-full w-7 border-r border-surface/80 last:border-r-0" style={{ background: ramp[c.ramp] }} />
              ))}
            </span>
            {ends && (
              <span className="num flex justify-between gap-3 text-caption leading-4 text-muted" aria-hidden>
                <span>{ends.low}</span>
                <span>{ends.high}</span>
              </span>
            )}
          </span>
          {scale.noData && (
            <span className="flex flex-col items-center gap-0.5" aria-hidden>
              <span className="dm-hatch h-2.5 w-5 rounded-full border border-line" />
              <span className="text-caption leading-4 whitespace-nowrap text-muted">{noDataLabel}</span>
            </span>
          )}
        </span>
      ) : (
        <span className="flex items-center gap-2 text-caption leading-4 text-muted">
          {scale.noData && <span className="dm-hatch h-2.5 w-5 flex-none rounded-full border border-line" aria-hidden />}
          {scale.noData ? noDataLabel : t('map.legend.empty')}
        </span>
      )}
    </button>
  );
}
