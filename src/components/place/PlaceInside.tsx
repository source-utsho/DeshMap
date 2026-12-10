import { ChartSection } from '@/components/charts/ChartSection';
import { ChoroplethMap, type ChoroplethDatum } from '@/components/charts/ChoroplethMap';
import { RankedBars, type RankedItem } from '@/components/charts/RankedBars';
import type { PlaceDetail } from '@/lib/data';
import type { RankedChild, ShapeSet } from '@/lib/data/profiles';
import { formatFiscalYear, formatTaka, formatTakaExact } from '@/lib/format';
import { placeName, placeShortName, type AnyPlaceTier } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { placePath } from '@/lib/ids';
import { childMeasure, childValue, groupByTier } from './rules';

type ChildTier = Exclude<AnyPlaceTier, 'national'>;

/**
 * The places inside this one, ranked the way `place_summary` ranks them (taka per person last
 * fiscal year where the population is known, else last year's value), on a small choropleth of
 * the same measure and in a list per kind of place. The list is the complete version of the map.
 */
export async function PlaceInside({ place, inside, shapes, prevFiscalYear }: { place: PlaceDetail; inside: RankedChild[]; shapes: ShapeSet | null; prevFiscalYear: string | null }) {
  const { lang, t } = await getT();
  if (inside.length === 0) return null;
  const measure = childMeasure(inside);
  const year = formatFiscalYear(prevFiscalYear, lang);
  const groups = groupByTier(inside);
  const valueText = (v: number | null) => {
    if (v === null) return t('place.inside.noPopulation');
    return measure === 'perPerson' ? t('place.inside.perPerson', { value: formatTakaExact(Math.round(v), lang) }) : formatTaka(v, lang);
  };

  const data: Record<string, ChoroplethDatum> = {};
  for (const c of inside) {
    const v = childValue(c, measure);
    data[c.placeId] = { value: v, title: `${placeShortName(c, lang)}: ${valueText(v)}`, href: placePath(c) };
  }
  const drawn = new Set(shapes?.shapes.map((s) => s.placeId));
  // The shapes' names are read in drawing order: highest first, across kinds of place (review
  // round 7: a pourashava at Tk 0 came before the union with money).
  const value = (id: string) => data[id]?.value ?? -1;
  const ordered = shapes ? { ...shapes, shapes: [...shapes.shapes].sort((a, b) => value(b.placeId) - value(a.placeId)) } : null;
  const notDrawn = inside.filter((c) => !drawn.has(c.placeId)).length;
  const legendMoney = (v: number) => (measure === 'perPerson' ? formatTakaExact(Math.round(v), lang) : formatTaka(v, lang));

  return (
    <ChartSection
      id="inside"
      title={t('place.inside.heading')}
      note={measure === 'perPerson' ? t('place.inside.note.perPerson', { year }) : t('place.inside.note.takaPrevFy', { year })}
    >
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:items-start">
        {ordered && ordered.shapes.length > 0 ? (
          <ChoroplethMap
            shapes={ordered}
            data={data}
            label={t('place.inside.mapLabel', { place: placeName(place, lang, 'of') })}
            format={legendMoney}
            words={{ none: t('place.map.none'), noData: t('place.map.noData'), legend: t('place.map.legend') }}
            note={notDrawn > 0 ? t('place.inside.notDrawn', { n: notDrawn }) : undefined}
            className="mx-auto w-full max-w-72 sm:sticky sm:top-20"
            testId="inside-map"
          />
        ) : (
          <div className="hidden sm:block" />
        )}
        <div className="flex flex-col gap-4" data-testid="inside-list">
          {groups.map((g) => {
            const items: RankedItem[] = g.items.map((c) => {
              const v = childValue(c, measure);
              const subs = [t('place.inside.allWorks', { n: c.nWorks })];
              if (c.nTenderOpen > 0) subs.push(t('place.inside.openTenders', { n: c.nTenderOpen }));
              return { key: c.placeId, label: placeShortName(c, lang), href: placePath(c), value: v, valueText: valueText(v), sub: subs.join(' · '), rank: c.rankInParent };
            });
            return (
              <div key={g.tier} data-tier={g.tier}>
                {groups.length > 1 && <h3 className="text-body font-semibold text-fg">{t(`place.group.${g.tier as ChildTier}`)}</h3>}
                <RankedBars items={items} lang={lang} numbered />
              </div>
            );
          })}
        </div>
      </div>
    </ChartSection>
  );
}
