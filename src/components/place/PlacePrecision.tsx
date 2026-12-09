import { ChartSection } from '@/components/charts/ChartSection';
import { SegmentBar } from '@/components/charts/SegmentBar';
import { PRECISION_SHARES } from '@/components/charts/scales';
import { PRECISION_ICONS } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/Skeleton';
import type { PlaceDetail, PlaceRef } from '@/lib/data';
import { getPlacePrecision } from '@/lib/data/profiles';
import { formatCount, formatPercent } from '@/lib/format';
import { placeName, precisionShape, type Precision } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { placementFacts } from './rules';

/** Exact places in the strongest ink, vaguer ones lighter (one hue, an ordinal ramp); unplaced in grey. */
function precisionInk(precision: Precision): string {
  if (precision === 6) return 'color-mix(in srgb, var(--muted) 30%, var(--surface-2))';
  const share = PRECISION_SHARES[precision];
  return share >= 100 ? 'var(--river)' : `color-mix(in srgb, var(--river) ${share}%, var(--surface-2))`;
}

export interface PlacePrecisionProps {
  place: PlaceDetail;
  /** Places above this one and how many works are known only as "somewhere in" each: not counted here. */
  coarser: { place: PlaceRef; n: number }[];
  /** Works bought by offices in this district (or this division's districts) with no place stated. */
  unplacedOffice: number;
}

/**
 * How exactly the place's works are known to be where they are (docs/SPEC.md §4 "shown honestly:
 * how many works could not be placed below this level"; CLAUDE.md "Location honesty"): the works
 * by the most exact place each has here, the share known no better than the place itself, and the
 * works of the places above that are kept out of this place's figures.
 */
export async function PlacePrecision({ place, coarser, unplacedOffice }: PlacePrecisionProps) {
  const { lang, t } = await getT();
  const rows = await getPlacePrecision(place.placeId);
  if (rows.length === 0) return null;
  const facts = placementFacts(place.tier, rows);
  const share = formatPercent(facts.share, lang);
  const statement =
    facts.vague === 0
      ? t('place.precision.allPrecise')
      : place.tier === 'national'
        ? t('place.precision.vagueNational', { n: formatCount(facts.vague, lang), share })
        : place.tier === 'division'
          ? t('place.precision.vagueDivision', { n: formatCount(facts.vague, lang), share })
          : t('place.precision.vague', { n: formatCount(facts.vague, lang), share, place: placeName(place, lang, 'of') });
  // The row of works known no better than this place is named after it: a city corporation's or a
  // pourashava's is not "an upazila" (the P4 badge's own words). A division's coarsest row is its districts'.
  const here = place.tier === 'national' || place.tier === 'division' ? null : facts.precision;

  return (
    <ChartSection id="precision" title={t('place.precision.heading')} footnote={<p>{t('place.precision.how')}</p>}>
      <div className="flex flex-col gap-3" data-testid="precision-breakdown">
        <SegmentBar segments={rows.map((r) => ({ key: String(r.precision), value: r.n, color: precisionInk(r.precision) }))} />
        <ul className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
          {rows.map((r) => {
            const Icon = PRECISION_ICONS[precisionShape(r.precision)];
            return (
              <li key={r.precision} data-precision={r.precision} className="flex min-h-11 items-center gap-2.5 border-b border-line">
                <Icon aria-hidden className="size-4 flex-none text-river" />
                <span className="min-w-0 flex-1 text-small text-fg">
                  {r.precision === here ? t('place.precision.levelHere', { place: placeName(place, lang, 'of') }) : t(`place.precision.level.${r.precision}`)}
                </span>
                <span className="num text-small font-semibold text-fg">{formatCount(r.n, lang)}</span>
                <span className="num w-11 flex-none text-right text-caption text-muted">{formatPercent(r.n / facts.total, lang)}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="flex flex-col gap-2 text-body text-fg" data-testid="precision-statement">
        <p>{statement}</p>
        {coarser
          .filter((c) => c.n > 0)
          .map((c) => (
            <p key={c.place.placeId} className="text-small text-muted">
              {t('place.precision.coarser', { n: formatCount(c.n, lang), place: placeName(c.place, lang, 'of') })}
            </p>
          ))}
        {unplacedOffice > 0 && (
          <p className="text-small text-muted">{t('place.precision.unplacedOffice', { n: formatCount(unplacedOffice, lang), place: placeName(place, lang, 'of') })}</p>
        )}
      </div>
    </ChartSection>
  );
}

export async function PlacePrecisionSkeleton() {
  const { t } = await getT();
  return (
    <ChartSection id="precision" title={t('place.precision.heading')}>
      <div className="flex flex-col gap-3" aria-hidden>
        <Skeleton className="h-2 w-full rounded-full" />
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-5 w-full" />
        ))}
      </div>
    </ChartSection>
  );
}
