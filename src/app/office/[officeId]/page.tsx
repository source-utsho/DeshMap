// ROUTE STUB — owner: the place/firm/office session (dev port 3243). Replace the body; keep the data calls.
// TODO(office): works it buys, total, firms it uses most and places it works in (getOfficeStats),
// by year; the dominant-firm indicator in context.

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { WorkList } from '@/components/feed/WorkList';
import { ShareButton } from '@/components/share/ShareButton';
import { PageFrame } from '@/components/shell/PageFrame';
import { Money } from '@/components/ui/Money';
import { StatBlock } from '@/components/ui/StatBlock';
import { getOffice, getWorksByOffice } from '@/lib/data';
import { formatCount } from '@/lib/format';
import { placeName } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { placePath } from '@/lib/ids';

type Props = { params: Promise<{ officeId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const office = await getOffice((await params).officeId);
  return office ? { title: office.name } : {};
}

export default async function OfficePage({ params }: Props) {
  const { officeId } = await params;
  const { lang, t } = await getT();
  const office = await getOffice(officeId);
  if (!office) notFound();
  const works = await getWorksByOffice(office.officeId);

  return (
    <PageFrame stub>
      <article data-testid="office-page">
        <h1 className="text-page font-bold text-fg">{office.name}</h1>
        <dl className="mt-2 flex flex-col gap-1 text-small">
          {office.organization && (
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-muted">{t('office.organization')}</dt>
              <dd className="text-fg">{office.organization}</dd>
            </div>
          )}
          {office.ministry && (
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-muted">{t('office.ministry')}</dt>
              <dd className="text-fg">{office.ministry}</dd>
            </div>
          )}
        </dl>
        {office.district && (
          <p className="mt-1 text-small">
            <Link href={placePath(office.district)}>{placeName(office.district, lang)}</Link>
          </p>
        )}
        <div className="mt-4 grid grid-cols-2 gap-4">
          <StatBlock label={t('office.stats.works')} value={formatCount(office.nWorks, lang)} />
          <StatBlock label={t('office.stats.total')} value={<Money taka={office.totalTaka} lang={lang} />} />
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <ShareButton kind="office" id={office.officeId} title={office.name} />
        </div>
        <section aria-labelledby="works-h" className="mt-8">
          <h2 id="works-h" className="text-title font-semibold text-fg">
            {t('office.works.heading')}
          </h2>
          <WorkList source={{ kind: 'office', officeId: office.officeId }} initial={works.items} nextCursor={works.nextCursor} className="mt-3" />
        </section>
      </article>
    </PageFrame>
  );
}
