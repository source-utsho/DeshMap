// The place page (docs/SPEC.md §4): a division, district, upazila / city corporation, union /
// pourashava or the whole country. What happens there in figures — this year and in all, per
// person against the middle place of its kind, by stage, year and type, the places inside, who
// does the work and who buys it, how exactly the works are placed — then the feed of its works.
// Owner: the place/firm/office session.

import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { Suspense } from 'react';
import { PlaceStages, PlaceTypes, PlaceYears } from '@/components/place/PlaceCharts';
import { PlaceHeader } from '@/components/place/PlaceHeader';
import { PlaceInside } from '@/components/place/PlaceInside';
import { JumpNav, PlaceKeyNumbers, type JumpLink } from '@/components/place/PlaceKeyNumbers';
import { PlaceParties, PlacePartiesSkeleton } from '@/components/place/PlaceParties';
import { PerPersonSection } from '@/components/place/PerPerson';
import { PlacePrecision, PlacePrecisionSkeleton } from '@/components/place/PlacePrecision';
import { PlaceWorks } from '@/components/place/PlaceWorks';
import { ownPrecision } from '@/components/place/rules';
import { PageFrame } from '@/components/shell/PageFrame';
import {
  feedClock,
  getPlaceAncestors,
  getPlaceFeed,
  getPlaceStats,
  getPlaceSummary,
  parseFeedFilters,
  pubBuiltAt,
  resolvePlace,
  type PlaceDetail,
  type PlaceRef,
  type PlaceSummary,
} from '@/lib/data';
import { getRankedChildren, getShapes } from '@/lib/data/profiles';
import { formatCount, formatDate, formatPercent, formatTaka } from '@/lib/format';
import { placeName, precisionBadge } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { placePath } from '@/lib/ids';

type Props = { params: Promise<{ placeId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { placeId } = await params;
  const { lang, t } = await getT();
  const place = await resolvePlace(placeId);
  if (!place) return {};
  const summary = await getPlaceSummary(place.placeId);
  const title = placeName(place, lang);
  const description =
    summary && summary.nWorks > 0
      ? t('place.meta.description', { place: title, works: t('common.count.works', { n: summary.nWorks }), taka: formatTaka(summary.taka, lang) })
      : t('place.meta.descriptionNoWorks', { place: title });
  const url = placePath(place);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: 'website', title, description, url, siteName: t('common.app.name'), locale: lang === 'bn' ? 'bn_BD' : 'en_GB' },
    twitter: { card: 'summary', title, description },
  };
}

/** The places above whose "somewhere in …" works this place's figures leave out, nearest first. */
function coarserPlaces(place: PlaceDetail, ancestors: PlaceRef[]): PlaceRef[] {
  const byTier = (tiers: string[]) => ancestors.filter((a) => tiers.includes(a.tier)).reverse();
  if (place.tier === 'union' || place.tier === 'pourashava') return byTier(['upazila', 'city_corporation', 'district']);
  if (place.tier === 'upazila' || place.tier === 'city_corporation') return byTier(['district']);
  return [];
}

export default async function PlacePage({ params, searchParams }: Props) {
  const { placeId } = await params;
  const { lang, t } = await getT();
  const place = await resolvePlace(placeId);
  if (!place) notFound();
  // A place that is no longer a unit of its own (a Dhaka thana, a union turned pourashava) stands for its successor.
  if (place.status !== 'current' && place.successorId) permanentRedirect(placePath({ placeId: place.successorId }));

  const filters = parseFeedFilters(await searchParams);
  const clock = feedClock();
  const id = place.placeId;
  const ancestors = await getPlaceAncestors(id, { includeNational: true });
  const coarser = coarserPlaces(place, ancestors);
  const [summary, byYear, byType, byStage, children, feed, siblings, childShapes, coarserSummaries, builtAt] = await Promise.all([
    getPlaceSummary(id),
    getPlaceStats(id, 'year'),
    getPlaceStats(id, 'type'),
    getPlaceStats(id, 'stage'),
    getRankedChildren(id),
    getPlaceFeed(id, { filters }),
    place.parentId ? getShapes(place.parentId, { size: 200 }) : Promise.resolve(null),
    getShapes(id, { size: 480 }),
    Promise.all(coarser.map((c) => getPlaceSummary(c.placeId))),
    pubBuiltAt(),
  ]);
  const parent = ancestors.at(-1) ?? null;
  const base = placePath(place);
  const unplacedOffice = place.tier === 'district' ? (summary?.nUnplacedOffice ?? 0) : place.tier === 'division' ? children.reduce((s, c) => s + c.nUnplacedOffice, 0) : 0;

  const links: JumpLink[] = [{ id: 'works', label: t('place.nav.works') }];
  if (summary) links.push({ id: 'per-person', label: t('place.nav.perPerson') });
  if (byStage.length) links.push({ id: 'stages', label: t('place.nav.stages') });
  if (byYear.length) links.push({ id: 'years', label: t('place.nav.years') });
  if (byType.length) links.push({ id: 'types', label: t('place.nav.types') });
  if (children.length) links.push({ id: 'inside', label: t('place.nav.inside') });
  links.push({ id: 'parties', label: t('place.nav.parties') }, { id: 'precision', label: t('place.nav.precision') });

  return (
    <PageFrame>
      <article data-testid="place-page" data-place={id} data-tier={place.tier} className="flex flex-col gap-8">
        <div className="flex flex-col gap-5">
          <PlaceHeader place={place} trail={ancestors} parent={parent} siblings={siblings} />
          {summary && <PlaceKeyNumbers summary={summary} />}
          {summary && <VagueLine place={place} summary={summary} />}
          <JumpNav links={links} />
        </div>

        {summary && <PerPersonSection place={place} summary={summary} parent={parent} />}
        <PlaceStages rows={byStage} base={base} />
        <PlaceYears rows={byYear} base={base} current={summary?.fiscalYear ?? clock.fiscalYear} previous={summary?.prevFiscalYear ?? null} />
        <PlaceTypes rows={byType} base={base} />
        <PlaceInside place={place} inside={children} shapes={childShapes} prevFiscalYear={summary?.prevFiscalYear ?? null} />
        <Suspense fallback={<PlacePartiesSkeleton />}>
          <PlaceParties place={place} />
        </Suspense>
        <Suspense fallback={<PlacePrecisionSkeleton />}>
          <PlacePrecision place={place} coarser={coarser.map((c, i) => ({ place: c, n: coarserSummaries[i]?.nPlacedHereOnly ?? 0 }))} unplacedOffice={unplacedOffice} />
        </Suspense>

        <div className="flex flex-col gap-1 text-caption text-muted">
          <p>{t('place.footer.counting')}</p>
          <p>{t('place.footer.asOf', { when: formatDate(builtAt.slice(0, 10), lang) })}</p>
        </div>

        {feed && <PlaceWorks feed={feed} base={base} />}
      </article>
    </PageFrame>
  );
}

/** The honest line under the key numbers: how many works are known no better than "somewhere in this place". */
async function VagueLine({ place, summary }: { place: PlaceDetail; summary: PlaceSummary }) {
  const { lang, t } = await getT();
  // The summary counts these for unions, upazilas and districts; the country and divisions say it in their section below.
  if (place.tier === 'national' || place.tier === 'division' || summary.nWorks === 0 || summary.nPlacedHereOnly === 0) return null;
  const text = t('place.precision.vague', {
    n: formatCount(summary.nPlacedHereOnly, lang),
    share: formatPercent(summary.nPlacedHereOnly / summary.nWorks, lang),
    badge: precisionBadge(ownPrecision(place.tier), lang),
  });
  return (
    <p className="text-small text-muted" data-testid="vague-line">
      {text}{' '}
      <a href="#precision" className="font-medium whitespace-nowrap">
        {t('place.nav.precision')} →
      </a>
    </p>
  );
}
