// The office page (docs/SPEC.md §5): a government buying office — the works it buys, how much, by
// year and stage, the firms it uses most, where its works are, the dominant-firm notes for its
// years, and its works. Owner: the place/firm/office session.

import { officeNameFor } from '@/lib/ai/organizations';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { ChartSection } from '@/components/charts/ChartSection';
import { DistrictMapList } from '@/components/charts/DistrictMapList';
import { RankedBars } from '@/components/charts/RankedBars';
import { StageBreakdown } from '@/components/charts/StageBreakdown';
import { YearChart } from '@/components/charts/YearChart';
import { yearChartProps } from '@/components/charts/year-props';
import { WorkList } from '@/components/feed/WorkList';
import { DominantNotes } from '@/components/firm/DominantNotes';
import { JumpNav, type JumpLink } from '@/components/place/PlaceKeyNumbers';
import { shareMetadata } from '@/components/share/metadata';
import { ShareButton } from '@/components/share/ShareButton';
import { OfficeFacts, officeWords } from '@/components/page/facts';
import { PageHeader } from '@/components/page/PageHeader';
import { postsLink, PostsSection } from '@/components/posts/PostsSection';
import { PageFrame } from '@/components/shell/PageFrame';
import { Money } from '@/components/ui/Money';
import { StatBlock } from '@/components/ui/StatBlock';
import { feedClock, getOffice, getWorksByOffice, pubBuiltAt } from '@/lib/data';
import { getOfficeProfile, getShapes } from '@/lib/data/profiles';
import { formatCount, formatDate, formatTaka } from '@/lib/format';
import { placeName } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { firmPath, officePath, placePath } from '@/lib/ids';
import { pagePosts } from '@/lib/posts/items';
import { netPagesFeed } from '@/lib/switches';

type Props = { params: Promise<{ officeId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, t } = await getT();
  const office = await getOffice((await params).officeId);
  // The not-found page's title, not the home's (review round 1).
  if (!office) return { title: t('common.notFound.title'), robots: { index: false } };
  const description = t('office.meta.description', { name: office.name, works: t('common.count.works', { n: office.nWorks }), taka: formatTaka(office.totalTaka, lang) });
  return shareMetadata({ kind: 'office', id: office.officeId, title: office.name, description, path: officePath(office.officeId), lang, siteName: t('common.app.name') });
}

export default async function OfficePage({ params }: Props) {
  const { officeId } = await params;
  const { lang, t } = await getT();
  const office = await getOffice(officeId);
  if (!office) notFound();
  const clock = feedClock();
  const [profile, works, districts, builtAt, posts] = await Promise.all([
    getOfficeProfile(office.officeId),
    getWorksByOffice(office.officeId),
    getShapes('BD', { districts: true }),
    pubBuiltAt(),
    pagePosts({ kind: 'office', id: office.officeId }, { lang, t }),
  ]);
  const count = (n: number) => t('common.count.works', { n });
  const name = officeNameFor(office.name, lang);
  const facts = officeWords(office, lang);
  const districtLink = office.district && <Link href={placePath(office.district)}>{placeName(office.district, lang)}</Link>;

  const links: JumpLink[] = [...(posts ? [await postsLink(posts)] : []), { id: 'works', label: t('place.nav.works') }];
  if (profile?.stages.length) links.push({ id: 'stages', label: t('place.nav.stages') });
  if (profile?.byYear.length) links.push({ id: 'years', label: t('place.nav.years') });
  if (profile?.firms.length) links.push({ id: 'firms', label: t('office.firms.heading') });
  if (profile?.districts.length) links.push({ id: 'where', label: t('office.where.heading') });

  return (
    <PageFrame>
      <article data-testid="office-page" data-office={office.officeId} className="flex flex-col gap-8">
        <div className="flex flex-col gap-5">
          {netPagesFeed() ? (
            <>
              <PageHeader
                kind="office"
                id={office.officeId}
                name={name}
                shareTitle={office.name}
                facts={facts && <OfficeFacts {...facts} />}
              />
              {(office.ministry || office.address) && (
                <dl className="flex flex-col gap-1 text-small">
                  {office.ministry && <Row label={t('office.ministry')} value={office.ministry} />}
                  {office.address && <Row label={t('office.address')} value={office.address} />}
                </dl>
              )}
            </>
          ) : (
            <header className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <p className="text-small text-muted">{t('office.kind')}</p>
                <h1 className="text-page font-bold break-words text-fg">{name}</h1>
              </div>
              <dl className="flex flex-col gap-1 text-small">
                {office.organization && <Row label={t('office.organization')} value={office.organization} />}
                {office.ministry && <Row label={t('office.ministry')} value={office.ministry} />}
                {office.district && <Row label={t('office.district')} value={districtLink} />}
                {office.address && <Row label={t('office.address')} value={office.address} />}
              </dl>
              <div className="flex flex-wrap gap-3">
                <ShareButton kind="office" id={office.officeId} title={office.name} />
              </div>
            </header>
          )}

          <div className="grid grid-cols-2 gap-x-4 gap-y-5 rounded-card border border-line bg-surface p-4" data-testid="office-key-numbers">
            <StatBlock label={t('office.stats.works')} value={formatCount(office.nWorks, lang)} />
            <StatBlock label={t('office.stats.total')} value={<Money taka={office.totalTaka} lang={lang} />} />
            <StatBlock label={t('office.stats.contracts')} value={formatCount(office.nContracts, lang)} />
            <StatBlock label={t('office.stats.contractTaka')} value={<Money taka={office.contractTaka} lang={lang} />} />
          </div>
          <JumpNav links={links} />
        </div>

        {profile && profile.stages.length > 0 && (
          <ChartSection id="stages" title={t('office.stages.heading')} note={t('office.stages.note')}>
            <StageBreakdown rows={profile.stages} lang={lang} />
          </ChartSection>
        )}

        {profile && profile.byYear.length > 0 && (
          <ChartSection id="years" title={t('office.years.heading')} note={t('office.years.note')}>
            <YearChart {...yearChartProps({ rows: profile.byYear, lang, t, current: clock.fiscalYear, unit: 'works' })} />
          </ChartSection>
        )}

        {profile && (
          <ChartSection id="firms" title={t('office.firms.heading')} note={profile.nFirms > 0 ? t('office.firms.note', { n: profile.nFirms }) : undefined}>
            {profile.firms.length > 0 ? (
              <RankedBars
                items={profile.firms.map((f) => ({
                  key: f.id,
                  label: f.name,
                  href: firmPath(f.id),
                  value: f.taka === null ? null : Number(f.taka),
                  valueText: formatTaka(f.taka, lang),
                  sub: t('place.parties.contracts', { n: f.nWorks }),
                }))}
                lang={lang}
                numbered
                testId="office-firms"
              />
            ) : (
              <p className="text-small text-muted">{t('office.firms.none')}</p>
            )}
          </ChartSection>
        )}

        {profile && <DominantNotes notes={profile.dominant} side="office" lang={lang} t={t} />}

        {profile && (profile.districts.length > 0 || profile.unplaced.n > 0) && (
          <ChartSection id="where" title={t('office.where.heading')} note={t('office.where.note')}>
            <DistrictMapList
              shapes={districts}
              areas={profile.districts}
              lang={lang}
              t={t}
              mapLabel={t('office.where.mapLabel')}
              countText={count}
              moreText={(n) => t('office.where.more', { n })}
              note={profile.unplaced.n > 0 ? t('office.where.unplaced', { n: profile.unplaced.n }) : undefined}
            />
          </ChartSection>
        )}

        <p className="text-caption text-muted">{t('place.footer.asOf', { when: formatDate(builtAt.slice(0, 10), lang) })}</p>

        {posts && <PostsSection posts={posts} name={name} className="border-t border-line pt-6" />}

        <section id="works" aria-labelledby="works-h" className="flex scroll-mt-16 flex-col gap-3 border-t border-line pt-6">
          <header className="flex flex-col gap-1">
            <h2 id="works-h" className="text-title font-semibold text-fg">
              {t('office.works.heading')}
            </h2>
            <p className="text-small text-muted">{t('office.works.note')}</p>
          </header>
          <WorkList source={{ kind: 'office', officeId: office.officeId }} initial={works.items} nextCursor={works.nextCursor} />
        </section>
      </article>
    </PageFrame>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-wrap gap-x-2">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-fg">{value}</dd>
    </div>
  );
}
