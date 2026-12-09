// ROUTE STUB — owner: the work-page session (dev port 3242). Replace the body; keep the data call.
// TODO(work): the whole story (docs/SPEC.md §3): mini-map (pin / line / shaded place), the story
// timeline (planned → tender → award → contract → status, missing steps "not published"),
// everything published per record, "what this means", citizens' media, read-aloud, Open Graph.

import { ExternalLink } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AiExplanation } from '@/components/ai/AiExplanation';
import { CitizenMedia } from '@/components/contrib/CitizenMedia';
import { ContributeEntry } from '@/components/contrib/ContributeEntry';
import { FollowButton } from '@/components/follow/FollowButton';
import { ReadAloud } from '@/components/offline/ReadAloud';
import { ShareButton } from '@/components/share/ShareButton';
import { PageFrame } from '@/components/shell/PageFrame';
import { DateText } from '@/components/ui/DateText';
import { Money } from '@/components/ui/Money';
import { PlaceBreadcrumb } from '@/components/ui/PlaceBreadcrumb';
import { PrecisionBadge } from '@/components/ui/PrecisionBadge';
import { StageChip } from '@/components/ui/StageChip';
import { IndicatorList } from '@/components/work/IndicatorList';
import { workHeadline } from '@/components/work/WorkCard';
import { getWork } from '@/lib/data';
import { daysUntil, formatDateTime } from '@/lib/format';
import { placeCrumbName, placeShortName, recordKindLabel, stageDateLabel } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { firmPath, officePath, placePath, workPath } from '@/lib/ids';
import { workSpeechText } from '@/lib/offline/speech';

type Props = { params: Promise<{ recordId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { recordId } = await params;
  const { lang } = await getT();
  const work = await getWork(recordId);
  if (!work) return {};
  // Every member record id shows this page; the anchor's address is the one to index and share.
  return { title: workHeadline(work.card, lang), alternates: { canonical: workPath(work.recordId) } };
}

export default async function WorkPage({ params }: Props) {
  const { recordId } = await params;
  const { lang, t } = await getT();
  const work = await getWork(recordId);
  if (!work) notFound();
  const { card } = work;
  const headline = workHeadline(card, lang);
  const original = work.titleEn ?? work.titleBn;
  const sourceUrls = Object.fromEntries(work.records.map((r) => [r.recordId, r.sourceUrl]));

  return (
    <PageFrame stub>
      <article data-testid="work-page" data-work-id={work.workId}>
        {work.trail.length > 0 && (
          <PlaceBreadcrumb
            label={t('common.place.trail')}
            places={work.trail.map((p) => ({ name: placeCrumbName(p, lang), href: placePath(p) }))}
          />
        )}
        <h1 className="mt-2 text-page font-bold text-fg">{headline}</h1>
        {original && original !== headline && (
          <p className="mt-1 text-small text-muted">
            <span className="sr-only">{t('work.title.original')}: </span>
            <span lang={work.titleEn ? 'en' : 'bn'}>{original}</span>
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
          <Money taka={card.valueTaka} kind={card.valueKind ?? undefined} lang={lang} size="page" />
          <StageChip stage={card.stage} lang={lang} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-small text-muted">
          {card.place && <span>{placeShortName(card.place, lang)}</span>}
          <PrecisionBadge precision={card.precision} lang={lang} />
        </div>
        {card.keyDate && (
          <p className="mt-2 text-small text-muted">
            {stageDateLabel(card.stage, lang, (daysUntil(card.keyDate) ?? 0) < 0)} <DateText date={card.keyDate} lang={lang} className="text-fg" />
          </p>
        )}

        <dl className="mt-5 grid grid-cols-1 gap-3 text-small">
          {work.firm && (
            <div>
              <dt className="text-muted">{t('work.party.firm')}</dt>
              <dd>
                <Link href={firmPath(work.firm.firmId)}>{work.firm.name}</Link>
              </dd>
            </div>
          )}
          {work.office && (
            <div>
              <dt className="text-muted">{t('work.party.office')}</dt>
              <dd>
                <Link href={officePath(work.office.officeId)}>{work.office.name}</Link>
              </dd>
            </div>
          )}
        </dl>

        <div className="mt-5 flex flex-wrap gap-3">
          <FollowButton kind="work" id={work.recordId} />
          <ShareButton kind="work" id={work.recordId} title={headline} />
          <ReadAloud text={workSpeechText(card, lang, headline)} />
        </div>

        <AiExplanation recordId={work.recordId} className="mt-6" />
        <IndicatorList indicators={work.indicators} sourceUrls={sourceUrls} className="mt-8" />

        <section aria-labelledby="records-h" id="records" className="mt-8">
          <h2 id="records-h" className="text-title font-semibold text-fg">
            {t('work.records.heading')}
          </h2>
          <ul className="mt-3 flex flex-col divide-y divide-line rounded-card border border-line bg-surface">
            {work.records.map((r) => (
              <li key={r.recordId} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 py-3 text-small">
                <span className="text-fg">
                  {recordKindLabel(r.kind, lang)} <span className="font-mono text-caption text-muted">{r.recordId}</span>
                </span>
                {r.sourceUrl && (
                  <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1">
                    {t('common.action.viewSource')}
                    <ExternalLink aria-hidden className="size-3.5" />
                  </a>
                )}
              </li>
            ))}
          </ul>
          {work.syncedAt && <p className="mt-2 text-caption text-muted">{t('common.synced.at', { when: formatDateTime(work.syncedAt, lang) })}</p>}
        </section>

        <CitizenMedia workId={work.workId} className="mt-8" />
        <ContributeEntry recordId={work.recordId} className="mt-8" />
      </article>
    </PageFrame>
  );
}
