// ROUTE STUB — owner: the place/firm/office session (dev port 3243). Replace the body; keep the data calls.
// TODO(firm): all contracts (total, count, by year — getFirmStats), where it works (map of places),
// offices it works for, completed / ongoing / overdue counts, debarment status with its source
// (said as "a firm of this name is on the debarment list": the match is by name), the list of works.

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { WorkList } from '@/components/feed/WorkList';
import { FollowButton } from '@/components/follow/FollowButton';
import { ShareButton } from '@/components/share/ShareButton';
import { PageFrame } from '@/components/shell/PageFrame';
import { Money } from '@/components/ui/Money';
import { StatBlock } from '@/components/ui/StatBlock';
import { getFirm, getWorksByFirm } from '@/lib/data';
import { formatCount } from '@/lib/format';
import { getT } from '@/lib/i18n/server';

type Props = { params: Promise<{ firmId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const firm = await getFirm((await params).firmId);
  return firm ? { title: firm.name } : {};
}

export default async function FirmPage({ params }: Props) {
  const { firmId } = await params;
  const { lang, t } = await getT();
  const firm = await getFirm(firmId);
  if (!firm) notFound();
  const works = await getWorksByFirm(firm.firmId);

  return (
    <PageFrame stub>
      <article data-testid="firm-page">
        <h1 className="text-page font-bold text-fg">{firm.name}</h1>
        {firm.address && (
          <p className="mt-1 text-small text-muted">
            <span className="sr-only">{t('firm.address')}: </span>
            {firm.address}
          </p>
        )}
        <div className="mt-4 grid grid-cols-2 gap-4">
          <StatBlock label={t('firm.stats.contracts')} value={formatCount(firm.nContracts, lang)} />
          <StatBlock label={t('firm.stats.total')} value={<Money taka={firm.totalTaka} lang={lang} />} />
          <StatBlock label={t('firm.stats.ongoing')} value={formatCount(firm.nOngoing, lang)} />
          <StatBlock label={t('firm.stats.completed')} value={formatCount(firm.nCompleted, lang)} />
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <FollowButton kind="firm" id={firm.firmId} />
          <ShareButton kind="firm" id={firm.firmId} title={firm.name} />
        </div>
        <section aria-labelledby="works-h" className="mt-8">
          <h2 id="works-h" className="text-title font-semibold text-fg">
            {t('firm.works.heading')}
          </h2>
          <WorkList source={{ kind: 'firm', firmId: firm.firmId }} initial={works.items} nextCursor={works.nextCursor} className="mt-3" />
        </section>
      </article>
    </PageFrame>
  );
}
