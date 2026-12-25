// /open-report/[id] — one open report (docs/SPEC.md §8): photos a citizen sent that match no work,
// with what they show, the road and the area they were sent for, the date and "from a citizen".
// Pending ones only to their author and moderators; everything else is not found. Never a pin or a
// line, and never part of any official record. Owner: the contributions session.
//
// Under the photos, "Which work is this?" (src/lib/contrib/answer.ts): every approved answer, by the
// work it names, and on an approved report the chooser to give one's own (one per device). While people's
// posts are on (network step 3, C66) the report and its answers stay to be read, and no answer is taken.

import { MapPin, MessageSquareReply, Route, Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AnswerChooser } from '@/components/contrib/AnswerChooser';
import { PhotoGallery } from '@/components/contrib/PhotoGallery';
import { ClientMessages } from '@/components/providers/ClientMessages';
import { PageFrame } from '@/components/shell/PageFrame';
import { PrecisionBadge } from '@/components/ui/PrecisionBadge';
import { workHeadline } from '@/components/work/WorkCard';
import { authorOf, currentViewer } from '@/lib/auth/viewer';
import { answerOffer, toAnswerChoice } from '@/lib/contrib/answer';
import { isOpenReportId } from '@/lib/contrib/open-report';
import { PHOTO_TAGS } from '@/lib/contrib/rules';
import { answerChoices, openReportView, reportAnswers } from '@/lib/data/open-reports';
import { formatDate } from '@/lib/format';
import { placeName, type Precision } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { placePath, workPath } from '@/lib/ids';
import { postsLive } from '@/lib/posts/live';

type Props = { params: Promise<{ id: string }> };

// Citizens' photos are not for search engines, approved or not.
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t('contrib.open.title'), robots: { index: false } };
}

export default async function OpenReportPage({ params }: Props) {
  const { id } = await params;
  if (!isOpenReportId(id)) notFound();
  const viewer = await currentViewer();
  const view = await openReportView(id, { ...authorOf(viewer), isAdmin: viewer.admin !== null });
  if (!view) notFound();
  const { lang, t } = await getT();
  const { report, place, road } = view;
  const photos = report.photos.filter((p) => !p.removed).sort((a, b) => PHOTO_TAGS.indexOf(a.tag) - PHOTO_TAGS.indexOf(b.tag));
  const date = formatDate(report.createdAt.slice(0, 10), lang);
  const answers = report.status === 'approved' ? await reportAnswers(id, authorOf(viewer)) : null;
  const offer = answerOffer({ reportStatus: report.status, photosUp: photos.length, own: answers?.own?.status ?? null });
  const closed = postsLive();
  const choices = offer === 'open' && report.open && !closed ? await answerChoices({ placeId: report.open.placeId, roadCode: report.open.roadCode }) : null;

  return (
    <PageFrame mapPlaceId={place?.placeId}>
      <article className="flex flex-col gap-5" data-testid="open-report-page" data-status={report.status}>
        <header>
          <h1 className="text-page font-bold text-fg">{t('contrib.open.title')}</h1>
          <p className="mt-1 flex items-center gap-2 text-small font-medium text-muted" data-testid="open-report-from">
            <Users aria-hidden className="size-4 flex-none" />
            {t('contrib.open.from', { date })}
          </p>
        </header>

        {report.status === 'pending' && (
          <p className="rounded-card border border-line bg-surface-2 p-3 text-small text-fg" role="note" data-testid="open-report-pending">
            {t('contrib.open.pendingNote')}
          </p>
        )}

        <section aria-labelledby="or-photos">
          <h2 id="or-photos" className="sr-only">
            {t('contrib.open.photos')}
          </h2>
          {photos.length ? (
            <ClientMessages namespaces={['contrib']}>
              <PhotoGallery photos={photos} />
            </ClientMessages>
          ) : (
            <p className="text-small text-muted">{t('contrib.open.noPhotos')}</p>
          )}
        </section>

        <dl className="grid grid-cols-1 gap-3 rounded-card border border-line bg-surface p-4">
          {report.open?.shows && (
            <div>
              <dt className="text-caption font-medium text-muted">{t('contrib.open.type')}</dt>
              <dd className="text-body font-semibold text-fg" data-testid="open-report-shows" data-shows={report.open.shows}>
                {t(`capture.shows.${report.open.shows}`)}
              </dd>
              <dd className="text-caption text-muted">{t('contrib.open.typeNote')}</dd>
            </div>
          )}
          {road && (
            <div>
              <dt className="text-caption font-medium text-muted">{t('contrib.open.road')}</dt>
              <dd className="flex items-center gap-1.5 text-body font-semibold text-fg" data-testid="open-report-road" data-road={road.code}>
                <Route aria-hidden className="size-4 flex-none text-muted" />
                {road.name ? <span lang="en">{road.name}</span> : t('contrib.open.roadNoName')}
              </dd>
            </div>
          )}
          {place && (
            <div>
              <dt className="text-caption font-medium text-muted">{t('contrib.open.place')}</dt>
              <dd className="flex items-center gap-1.5 text-body font-semibold">
                <MapPin aria-hidden className="size-4 flex-none text-muted" />
                <Link href={placePath(place)} className="tap" data-testid="open-report-place" data-place={place.placeId}>
                  {placeName(place, lang)}
                </Link>
              </dd>
            </div>
          )}
        </dl>

        {/* While closed, a question that nobody has answered is not asked. */}
        {answers && (!closed || answers.groups.length > 0 || answers.own) && (
          <section aria-labelledby="or-answers" className="flex flex-col gap-3" data-testid="report-answers" data-offer={offer}>
            <h2 id="or-answers" className="flex items-center gap-2 text-title font-semibold text-fg">
              <MessageSquareReply aria-hidden className="size-5 flex-none text-muted" />
              {t('contrib.answer.heading')}
            </h2>
            {answers.groups.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {answers.groups.map((g) => (
                  <li key={g.workKey} className="rounded-card border border-line bg-surface p-3" data-testid="report-answer" data-work={g.workKey} data-count={g.count}>
                    <p className="text-caption font-medium text-muted">{t('contrib.answer.says', { n: g.count })}</p>
                    {g.work ? (
                      <>
                        <Link href={workPath(g.work.anchorRecordId)} className="mt-0.5 block text-body font-semibold">
                          {workHeadline(g.work, lang)}
                        </Link>
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-small text-muted">
                          {g.work.place && placeName(g.work.place, lang)}
                          <PrecisionBadge precision={g.work.precision as Precision} lang={lang} />
                        </p>
                      </>
                    ) : (
                      <p className="mt-0.5 text-small text-muted">{t('contrib.answer.workGone')}</p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              offer !== 'none' && <p className="text-small text-muted" data-testid="report-answers-none">{t('contrib.answer.none')}</p>
            )}
            {answers.groups.length > 1 && <p className="text-small text-fg">{t('contrib.answer.several')}</p>}
            {answers.groups.length > 0 && <p className="text-caption text-muted">{t('contrib.answer.note')}</p>}
            {answers.own && (
              <p className="rounded-card border border-line bg-surface-2 p-3 text-small text-fg" role="note" data-testid="report-answer-own" data-status={answers.own.status}>
                {t(answers.own.status === 'pending' ? 'contrib.answer.waiting' : 'contrib.answer.answered', { work: answers.own.work ? workHeadline(answers.own.work, lang) : t('contrib.answer.workGone') })}
              </p>
            )}
            {choices && report.open && (
              <ClientMessages namespaces={['contrib']}>
                <AnswerChooser
                  openReportId={id}
                  road={road ? { name: road.name, works: choices.road.map(toAnswerChoice) } : null}
                  area={{ name: place ? placeName(place, lang) : '', works: choices.area.map(toAnswerChoice) }}
                />
              </ClientMessages>
            )}
          </section>
        )}

        <p className="text-small text-muted">{t('contrib.open.note')}</p>
      </article>
    </PageFrame>
  );
}
