import { ChartSection } from '@/components/charts/ChartSection';
import { RankedBars, type RankedItem } from '@/components/charts/RankedBars';
import { Skeleton } from '@/components/ui/Skeleton';
import type { PlaceDetail, TopParty } from '@/lib/data';
import { officeNameFor } from '@/lib/ai/organizations';
import { getPlaceParties } from '@/lib/data/profiles';
import { formatTaka } from '@/lib/format';
import { uiWord } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { firmPath, officePath } from '@/lib/ids';

function items(parties: TopParty[], href: (id: string) => string, sub: (n: number) => string, lang: 'bn' | 'en'): RankedItem[] {
  return parties.map((p) => ({ key: p.id, label: officeNameFor(p.name, lang), href: href(p.id), value: p.taka === null ? null : Number(p.taka), valueText: p.taka === null ? uiWord('notPublished', lang) : formatTaka(p.taka, lang), sub: sub(p.nWorks) }));
}

/**
 * The firms holding the most contract value and the offices buying the most among the place's
 * works. For a big district or a division the first answer after a rebuild takes up to a few
 * seconds, so the page streams it in (see PlacePartiesSkeleton).
 */
export async function PlaceParties({ place }: { place: PlaceDetail }) {
  const { lang, t } = await getT();
  const { firms, offices } = await getPlaceParties(place.placeId, 5);
  const national = place.tier === 'national';
  // The country's lists come from the firms' and offices' own totals: contracts and works of their own.
  const firmSub = (n: number) => (national ? t('place.parties.contracts', { n }) : t('common.count.works', { n }));
  const officeSub = (n: number) => t('common.count.works', { n });
  return (
    <ChartSection id="parties" title={t('place.parties.heading')} note={national ? t('place.parties.note.national') : t('place.parties.note.place')}>
      {firms.length === 0 && offices.length === 0 ? (
        <p className="text-small text-muted">{t('place.parties.none')}</p>
      ) : (
        <div className="flex flex-col gap-6">
          {firms.length > 0 && (
            <div>
              <h3 className="text-body font-semibold text-fg">{t('place.parties.firms')}</h3>
              <RankedBars items={items(firms, firmPath, firmSub, lang)} lang={lang} numbered testId="top-firms" />
            </div>
          )}
          {offices.length > 0 && (
            <div>
              <h3 className="text-body font-semibold text-fg">{t('place.parties.offices')}</h3>
              <RankedBars items={items(offices, officePath, officeSub, lang)} lang={lang} numbered testId="top-offices" />
            </div>
          )}
        </div>
      )}
    </ChartSection>
  );
}

/** What stands in for the lists while they are worked out: the same shape, so nothing jumps. */
export async function PlacePartiesSkeleton() {
  const { t } = await getT();
  return (
    <ChartSection id="parties" title={t('place.parties.heading')}>
      <div className="flex flex-col gap-4" aria-hidden>
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex flex-col gap-2">
            <div className="flex justify-between gap-4">
              <Skeleton className="h-4 w-3/5" />
              <Skeleton className="h-4 w-16" />
            </div>
            <Skeleton className="h-2 w-full" />
          </div>
        ))}
      </div>
    </ChartSection>
  );
}
