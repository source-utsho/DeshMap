// ROUTE STUB — owner: the place/firm/office session (dev port 3243). Replace the body; keep the data calls.
// TODO(place): totals for this fiscal year and all time, taka per person against the parent and the
// country (ComparisonBar), works by type, by stage, year by year (chart), top firms and offices,
// children ranked, "how many works could not be placed below this level", the mini-map. The feed
// below is the shared one (src/components/feed) and stays.

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { FeedSections } from '@/components/feed/FeedSections';
import { FollowButton } from '@/components/follow/FollowButton';
import { ShareButton } from '@/components/share/ShareButton';
import { PageFrame } from '@/components/shell/PageFrame';
import { Money } from '@/components/ui/Money';
import { PlaceBreadcrumb } from '@/components/ui/PlaceBreadcrumb';
import { StatBlock } from '@/components/ui/StatBlock';
import { getPlaceAncestors, getPlaceChildren, getPlaceFeed, getPlaceSummary, parseFeedFilters, resolvePlace } from '@/lib/data';
import { formatCount, formatFiscalYear } from '@/lib/format';
import { placeCrumbName, placeName, placeShortName } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { placePath } from '@/lib/ids';

type Props = { params: Promise<{ placeId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { placeId } = await params;
  const { lang } = await getT();
  const place = await resolvePlace(placeId);
  return place ? { title: placeName(place, lang) } : {};
}

export default async function PlacePage({ params, searchParams }: Props) {
  const { placeId } = await params;
  const { lang, t } = await getT();
  const place = await resolvePlace(placeId);
  if (!place) notFound();
  // A place that is no longer a unit of its own (a Dhaka thana, a union turned pourashava) stands for its successor.
  if (place.status !== 'current' && place.successorId) permanentRedirect(placePath({ placeId: place.successorId }));

  const filters = parseFeedFilters(await searchParams);
  const [trail, summary, children, feed] = await Promise.all([
    getPlaceAncestors(place.placeId),
    getPlaceSummary(place.placeId),
    getPlaceChildren(place.placeId),
    getPlaceFeed(place.placeId, { filters }),
  ]);
  const title = placeName(place, lang);

  return (
    <PageFrame stub>
      <article data-testid="place-page" data-place={place.placeId}>
        {trail.length > 0 && (
          <PlaceBreadcrumb
            label={t('common.place.trail')}
            places={[...trail.map((p) => ({ name: placeCrumbName(p, lang), href: placePath(p) })), { name: placeShortName(place, lang) }]}
          />
        )}
        <h1 className="mt-2 text-page font-bold text-fg">{title}</h1>

        {summary && (
          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4">
            <StatBlock label={t('place.stats.worksFy')} value={formatCount(summary.nWorksFy, lang)} note={summary.fiscalYear ? t('place.stats.fy', { year: formatFiscalYear(summary.fiscalYear, lang) }) : undefined} />
            <StatBlock label={t('place.stats.takaFy')} value={<Money taka={summary.takaFy} lang={lang} />} />
            <StatBlock label={t('place.stats.works')} value={formatCount(summary.nWorks, lang)} />
            <StatBlock label={t('place.stats.taka')} value={<Money taka={summary.taka} lang={lang} />} />
          </div>
        )}

        <div className="mt-5 flex flex-wrap gap-3">
          <FollowButton kind="place" id={place.placeId} />
          <ShareButton kind="place" id={place.placeId} title={title} />
        </div>

        <section aria-labelledby="feed-h" className="mt-8">
          <h2 id="feed-h" className="sr-only">
            {t('feed.heading')}
          </h2>
          {feed && <FeedSections feed={feed} />}
        </section>

        {children.length > 0 && (
          <section aria-labelledby="children-h" className="mt-10">
            <h2 id="children-h" className="text-title font-semibold text-fg">
              {t('place.children.heading')}
            </h2>
            <ul className="mt-3 grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              {children.map((c) => (
                <li key={c.placeId} className="flex items-baseline justify-between gap-3 border-b border-line py-2.5 text-small">
                  <Link href={placePath(c)}>{placeShortName(c, lang)}</Link>
                  <span className="num text-muted">{t('common.count.works', { n: c.nWorks })}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>
    </PageFrame>
  );
}
