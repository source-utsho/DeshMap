import type { ReactNode } from 'react';
import type { AreaCount, ShapeSet } from '@/lib/data/profiles';
import { formatCount, formatTaka } from '@/lib/format';
import { placeShortName, type Lang, type Translator } from '@/lib/i18n';
import { placePath } from '@/lib/ids';
import { ChoroplethMap, type ChoroplethDatum } from './ChoroplethMap';
import { RankedBars, type RankedItem } from './RankedBars';

export interface DistrictMapListProps {
  /** Every district of the country (getShapes('BD', { districts: true })). */
  shapes: ShapeSet | null;
  areas: AreaCount[];
  lang: Lang;
  t: Translator;
  /** "Districts where this firm has works". */
  mapLabel: string;
  /** How the count is said: "12 works", "12 contracts". */
  countText: (n: number) => string;
  /** "3 more districts". */
  moreText: (n: number) => string;
  /** Under the map: the works with no place. */
  note?: ReactNode;
  shown?: number;
}

/**
 * Where a firm or an office works: the 64 districts shaded by how many of its works each holds
 * (the same ramp as every map of the product), and the districts in a ranked list, the long tail
 * folded away. The list is the complete version of the map.
 */
export function DistrictMapList({ shapes, areas, lang, t, mapLabel, countText, moreText, note, shown = 6 }: DistrictMapListProps) {
  const byId = new Map(areas.map((a) => [a.place.placeId, a]));
  const data: Record<string, ChoroplethDatum> = {};
  for (const s of shapes?.shapes ?? []) {
    const a = byId.get(s.placeId);
    data[s.placeId] = { value: a?.n ?? 0, title: `${placeShortName(s, lang)}: ${countText(a?.n ?? 0)}`, href: placePath(s) };
  }
  const max = areas[0]?.n ?? 0;
  const items: RankedItem[] = areas.map((a) => ({
    key: a.place.placeId,
    label: placeShortName(a.place, lang),
    href: placePath(a.place),
    value: a.n,
    valueText: countText(a.n),
    sub: formatTaka(a.taka, lang),
  }));
  const rest = items.slice(shown);
  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:items-start">
      {shapes && shapes.shapes.length > 0 && (
        <ChoroplethMap
          shapes={shapes}
          data={data}
          label={mapLabel}
          format={(v) => formatCount(v, lang)}
          words={{ none: t('place.map.none'), noData: t('place.map.noData'), legend: t('place.map.legend') }}
          note={note}
          className="mx-auto w-full max-w-64 sm:sticky sm:top-20"
          testId="district-map"
        />
      )}
      <div data-testid="district-list">
        <RankedBars items={items.slice(0, shown)} lang={lang} max={max} />
        {rest.length > 0 && (
          <details className="group">
            <summary className="tap inline-flex list-none items-center text-small font-medium text-accent [&::-webkit-details-marker]:hidden">{moreText(rest.length)}</summary>
            <RankedBars items={rest} lang={lang} max={max} />
          </details>
        )}
      </div>
    </div>
  );
}
