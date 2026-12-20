// /open-report/[id] — one open report (docs/SPEC.md §8): photos a citizen sent that match no work,
// with what they show, the road and the area they were sent for, the date and "from a citizen".
// Pending ones only to their author and moderators; everything else is not found. Never a pin or a
// line, and never part of any official record. Owner: the contributions session.

import { MapPin, Route, Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PhotoGallery } from '@/components/contrib/PhotoGallery';
import { ClientMessages } from '@/components/providers/ClientMessages';
import { PageFrame } from '@/components/shell/PageFrame';
import { authorOf, currentViewer } from '@/lib/auth/viewer';
import { isOpenReportId } from '@/lib/contrib/open-report';
import { PHOTO_TAGS } from '@/lib/contrib/rules';
import { openReportView } from '@/lib/data/open-reports';
import { formatDate } from '@/lib/format';
import { placeName } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { placePath } from '@/lib/ids';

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

        <p className="text-small text-muted">{t('contrib.open.note')}</p>
      </article>
    </PageFrame>
  );
}
