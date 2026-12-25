// The firm page (docs/SPEC.md §5): a contractor's government contracts — how many, how much, by
// year, where, for which offices, how they stand — whether a firm of its name is on the e-GP
// debarment list, and its works. Owner: the place/firm/office session.

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ChartSection } from '@/components/charts/ChartSection';
import { DistrictMapList } from '@/components/charts/DistrictMapList';
import { RankedBars } from '@/components/charts/RankedBars';
import { StageBreakdown } from '@/components/charts/StageBreakdown';
import { YearChart } from '@/components/charts/YearChart';
import { yearChartProps } from '@/components/charts/year-props';
import { WorkList } from '@/components/feed/WorkList';
import { DebarmentStatus } from '@/components/firm/DebarmentStatus';
import { DominantNotes } from '@/components/firm/DominantNotes';
import { FollowButton } from '@/components/follow/FollowButton';
import { JumpNav, type JumpLink } from '@/components/place/PlaceKeyNumbers';
import { FirmFacts, firmWords } from '@/components/page/facts';
import { PageHeader } from '@/components/page/PageHeader';
import { postsLink, PostsSection } from '@/components/posts/PostsSection';
import { shareMetadata } from '@/components/share/metadata';
import { ShareButton } from '@/components/share/ShareButton';
import { PageFrame } from '@/components/shell/PageFrame';
import { Money } from '@/components/ui/Money';
import { StatBlock } from '@/components/ui/StatBlock';
import { feedClock, getFirm, getWorksByFirm, pubBuiltAt } from '@/lib/data';
import { getFirmProfile, getShapes } from '@/lib/data/profiles';
import { dhakaParts, formatCount, formatDate, formatTaka, toDigits } from '@/lib/format';
import { getT } from '@/lib/i18n/server';
import { firmPath, officePath } from '@/lib/ids';
import { pagePosts } from '@/lib/posts/items';
import { netPagesFeed } from '@/lib/switches';

type Props = { params: Promise<{ firmId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, t } = await getT();
  const firm = await getFirm((await params).firmId);
  // The not-found page's title, not the home's (review round 1).
  if (!firm) return { title: t('common.notFound.title'), robots: { index: false } };
  const description = t('firm.meta.description', { name: firm.name, contracts: formatCount(firm.nContracts, lang), taka: formatTaka(firm.totalTaka, lang) });
  const meta = shareMetadata({ kind: 'firm', id: firm.firmId, title: firm.name, description, path: firmPath(firm.firmId), lang, siteName: t('common.app.name') });
  return { ...meta, openGraph: { ...meta.openGraph, type: 'profile' } };
}

export default async function FirmPage({ params }: Props) {
  const { firmId } = await params;
  const { lang, t } = await getT();
  const firm = await getFirm(firmId);
  if (!firm) notFound();
  const clock = feedClock();
  const [profile, works, districts, builtAt, posts] = await Promise.all([
    getFirmProfile(firm.firmId),
    getWorksByFirm(firm.firmId),
    getShapes('BD', { districts: true }),
    pubBuiltAt(),
    pagePosts({ kind: 'firm', id: firm.firmId }, { lang, t }),
  ]);
  const facts = firmWords(firm, t);
  const contracts = (n: number) => t('place.parties.contracts', { n });
  const year = (d: string | null) => (d ? toDigits(dhakaParts(d)?.year ?? '', lang) : null);
  const first = year(firm.firstSigned);
  const last = year(firm.lastSigned);

  const links: JumpLink[] = [...(posts ? [await postsLink(posts)] : []), { id: 'works', label: t('place.nav.works') }];
  if (profile?.stages.length) links.push({ id: 'stages', label: t('place.nav.stages') });
  if (profile?.byYear.length) links.push({ id: 'years', label: t('place.nav.years') });
  if (profile?.districts.length) links.push({ id: 'where', label: t('firm.where.heading') });
  if (profile?.offices.length) links.push({ id: 'offices', label: t('firm.offices.heading') });

  return (
    <PageFrame>
      <article data-testid="firm-page" data-firm={firm.firmId} className="flex flex-col gap-8">
        <div className="flex flex-col gap-5">
          {netPagesFeed() ? (
            <>
              <PageHeader
                kind="firm"
                id={firm.firmId}
                name={firm.name}
                facts={facts && <FirmFacts {...facts} />}
              />
              {firm.tendererId && (
                <p className="text-caption text-muted">
                  {t('firm.account')}: <span className="font-mono">{firm.tendererId}</span>
                </p>
              )}
            </>
          ) : (
            <header className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <p className="text-small text-muted">{t('firm.kind')}</p>
                <h1 className="text-page font-bold break-words text-fg">{firm.name}</h1>
                {firm.address && (
                  <p className="text-small text-muted">
                    <span className="sr-only">{t('firm.address')}: </span>
                    {firm.address}
                  </p>
                )}
                {firm.tendererId && (
                  <p className="text-caption text-muted">
                    {t('firm.account')}: <span className="font-mono">{firm.tendererId}</span>
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-3">
                <FollowButton kind="firm" id={firm.firmId} />
                <ShareButton kind="firm" id={firm.firmId} title={firm.name} />
              </div>
            </header>
          )}

          <DebarmentStatus firm={firm} lang={lang} t={t} today={clock.today} />

          <div className="grid grid-cols-2 gap-x-4 gap-y-5 rounded-card border border-line bg-surface p-4" data-testid="firm-key-numbers">
            <StatBlock
              label={t('firm.stats.contracts')}
              value={formatCount(firm.nContracts, lang)}
              note={first && last ? `${t('firm.stats.period')} ${first === last ? first : t('firm.stats.periodValue', { from: first, to: last })}` : undefined}
            />
            <StatBlock label={t('firm.stats.total')} value={<Money taka={firm.totalTaka} lang={lang} />} />
            <StatBlock label={t('firm.stats.offices')} value={formatCount(profile?.nOffices ?? firm.nOffices, lang)} />
            {profile && <StatBlock label={t('firm.stats.districts')} value={formatCount(profile.districts.length, lang)} />}
          </div>
          <JumpNav links={links} />
        </div>

        {profile && profile.stages.length > 0 && (
          <ChartSection id="stages" title={t('firm.stages.heading')} note={t('firm.stages.note')}>
            <StageBreakdown rows={profile.stages} lang={lang} />
            {firm.nOnTime + firm.nLate > 0 && <p className="text-small text-muted">{t('firm.stages.onTime', { onTime: firm.nOnTime, late: firm.nLate })}</p>}
          </ChartSection>
        )}

        {profile && profile.byYear.length > 0 && (
          <ChartSection id="years" title={t('firm.years.heading')} note={t('firm.years.note')}>
            <YearChart {...yearChartProps({ rows: profile.byYear, lang, t, current: clock.fiscalYear, unit: 'contracts' })} />
          </ChartSection>
        )}

        {profile && (profile.districts.length > 0 || profile.unplaced.n > 0) && (
          <ChartSection id="where" title={t('firm.where.heading')} note={t('firm.where.note')}>
            <DistrictMapList
              shapes={districts}
              areas={profile.districts}
              lang={lang}
              t={t}
              mapLabel={t('firm.where.mapLabel')}
              countText={contracts}
              moreText={(n) => t('firm.where.more', { n })}
              note={profile.unplaced.n > 0 ? t('firm.where.unplaced', { n: profile.unplaced.n }) : undefined}
            />
          </ChartSection>
        )}

        {profile && profile.offices.length > 0 && (
          <ChartSection id="offices" title={t('firm.offices.heading')} note={t('firm.offices.note', { n: profile.nOffices })}>
            <RankedBars
              items={profile.offices.map((o) => ({
                key: o.id,
                label: o.name,
                href: officePath(o.id),
                value: o.taka === null ? null : Number(o.taka),
                valueText: formatTaka(o.taka, lang),
                sub: contracts(o.nWorks),
              }))}
              lang={lang}
              numbered
              testId="firm-offices"
            />
          </ChartSection>
        )}

        {profile && <DominantNotes notes={profile.dominant} side="firm" lang={lang} t={t} />}

        <p className="text-caption text-muted">{t('place.footer.asOf', { when: formatDate(builtAt.slice(0, 10), lang) })}</p>

        {posts && <PostsSection posts={posts} name={firm.name} className="border-t border-line pt-6" />}

        <section id="works" aria-labelledby="works-h" className="flex scroll-mt-16 flex-col gap-3 border-t border-line pt-6">
          <header className="flex flex-col gap-1">
            <h2 id="works-h" className="text-title font-semibold text-fg">
              {t('firm.works.heading')}
            </h2>
            <p className="text-small text-muted">{t('firm.works.note')}</p>
          </header>
          <WorkList source={{ kind: 'firm', firmId: firm.firmId }} initial={works.items} nextCursor={works.nextCursor} />
        </section>
      </article>
    </PageFrame>
  );
}
