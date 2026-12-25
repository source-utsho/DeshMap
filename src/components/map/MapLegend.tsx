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
  /** The words of the "about here" ring; null while no marker may show (HomeView.about). */
  about: string | null;
  onOpen: () => void;
  className?: string;
}

/**
 * The key to the place shading (docs/DESIGN.md "Colour": "legend always visible"): what is counted,
 * by which tier, the ramp from least to most with its two ends, and the hatched "no data". A tap
 * opens the layers panel, where the metric is changed.
 */
export function MapLegend({ legend, metric, tier, chosen, about, onOpen, className }: MapLegendProps) {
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
      data-testid="map-legend"
      data-map-overlay
      data-tier={tier}
      data-metric={metric}
      className={cn('pressable flex max-w-[calc(100vw-6rem)] flex-col gap-1 rounded-2xl bg-surface/95 px-3 py-1.5 text-left shadow-float lg:max-w-sm', className)}
    >
      <span className="text-caption leading-4 text-fg">
        <span className="font-semibold">{title}</span> <span className="text-muted">· {t(`map.legend.by.${tier}`)}</span>
      </span>
      {scale.classes.length > 0 ? (
        <span className="num flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-caption leading-4 text-muted">
          {ends && <span aria-hidden className="whitespace-nowrap">{ends.low}</span>}
          <span className="flex h-2.5 overflow-hidden rounded-full" aria-hidden>
            {scale.classes.map((c) => (
              <span key={c.ramp} className="h-full w-5 border-r border-surface/80 last:border-r-0" style={{ background: ramp[c.ramp] }} />
            ))}
          </span>
          {ends && <span aria-hidden className="whitespace-nowrap">{ends.high}</span>}
          {scale.noData && (
            <span className="ml-1 flex items-center gap-1" aria-hidden>
              <span className="dm-hatch h-2.5 w-4 flex-none rounded-full border border-line" />
              <span className="whitespace-nowrap">{noDataLabel}</span>
            </span>
          )}
        </span>
      ) : (
        <span className="flex items-center gap-1.5 text-caption leading-4 text-muted">
          {scale.noData && <span className="dm-hatch h-2.5 w-4 flex-none rounded-full border border-line" aria-hidden />}
          {scale.noData ? noDataLabel : t('map.legend.empty')}
        </span>
      )}
      {/* From the union tier the map draws roads being worked on as coloured lines and works at a
          known spot as dots: said here, or a blue line reads as a river (review round 3). */}
      {tier === 'union' && (
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-caption leading-4 text-muted" data-testid="legend-marks">
          <span className="flex items-center gap-1">
            {/* dashed as on the map (data-layers ROAD_DASH) */}
            <span aria-hidden className="dm-road-swatch h-1 w-4 rounded-full ring-1 ring-surface" />
            {t('map.legend.lines')}
          </span>
          {/* a road found by its name in the title (method 9): thinner, as on the map (data-layers ROAD_WIDTHS) */}
          <span className="flex items-center gap-1" data-testid="legend-lines-named">
            <span aria-hidden className="dm-road-swatch h-0.5 w-4 rounded-full ring-1 ring-surface" />
            {t('map.legend.linesNamed')}
          </span>
          <span className="flex items-center gap-1">
            <span aria-hidden className="size-2.5 rounded-full border-2 border-surface bg-st-open" />
            {t('map.legend.pins')}
          </span>
          {about && (
            <span className="flex items-center gap-1" data-testid="legend-about">
              {/* the map's own ring, a little smaller (src/lib/map/images.ts) */}
              <svg aria-hidden viewBox="0 0 18 18" className="size-3.5 flex-none fill-surface stroke-st-open">
                <circle cx="9" cy="9" r="7.75" strokeWidth="2.5" pathLength="100" strokeDasharray="7.75 4.75" />
              </svg>
              {about}
            </span>
          )}
          <span>({t('map.legend.marksColour')})</span>
        </span>
      )}
      {/* The name is the visible words, then the classes in full for a screen reader: an aria-label
          that differs from what is seen breaks voice control (WCAG 2.5.3; review round 1). */}
      {scale.classes.length > 0 && (
        <span className="sr-only">
          . {ranges.map((r) => r.text).join(', ')}
          {scale.noData ? `, ${noDataLabel}` : ''}
        </span>
      )}
      <span className="sr-only">. {t('map.legend.open')}</span>
    </button>
  );
}
