// SLOT — owner: the contributions session. What citizens added to a work and a moderator approved:
// photos (before / during / after), the site they pinned, their reports; and the visitor's own
// items still waiting, marked as such and seen by nobody else. Then the open reports a citizen said
// are of this work (src/lib/contrib/answer.ts), both the report and the answer approved: their
// photos, with "a citizen says this is this work" and a link to the report. Renders nothing when
// there is nothing to show (CLAUDE.md: user content is invisible until a moderator approves it).

import { MapPin, MessageSquareReply, Users } from 'lucide-react';
import Link from 'next/link';
import { ClientMessages } from '@/components/providers/ClientMessages';
import { cn } from '@/components/ui/cn';
import { authorOf, currentViewer } from '@/lib/auth/viewer';
import { memberRecordIds } from '@/lib/contrib/places';
import { PHOTO_TAGS } from '@/lib/contrib/rules';
import { openReportPath } from '@/lib/contrib/open-report';
import { listForRecords, reportsAnsweredFor } from '@/lib/contrib/store';
import { formatDate, formatNumber } from '@/lib/format';
import { getT } from '@/lib/i18n/server';
import { ContributionCard } from './ContributionCard';
import { PhotoGallery, type GalleryPhoto } from './PhotoGallery';

export interface CitizenMediaProps {
  /** `pub.work.work_id`; app tables key by record id, so the work's member records are looked up. */
  workId: string;
  className?: string;
}

export async function CitizenMedia({ workId, className }: CitizenMediaProps) {
  const [recordIds, viewer] = await Promise.all([memberRecordIds(workId), currentViewer()]);
  const [{ approved, ownPending }, answered] = await Promise.all([listForRecords(recordIds, authorOf(viewer)), reportsAnsweredFor(recordIds)]);
  if (!approved.length && !ownPending.length && !answered.length) return null;
  const { lang, t } = await getT();

  // Before, then during, then after: the story in the order it happened.
  const photos: GalleryPhoto[] = approved
    .filter((c) => c.kind === 'photos')
    .flatMap((c) => c.photos)
    .sort((a, b) => PHOTO_TAGS.indexOf(a.tag) - PHOTO_TAGS.indexOf(b.tag));
  const reports = approved.filter((c) => c.kind === 'report' && c.report);
  const pins = approved.filter((c) => c.kind === 'pin' && c.pin);

  return (
    <section aria-labelledby="citizen-h" data-testid="citizen-media" className={cn(className)}>
      <h2 id="citizen-h" className="text-title font-semibold text-fg">
        {t('contrib.media.heading')}
      </h2>
      {(approved.length > 0 || answered.length > 0) && (
        <p className="mt-1 flex gap-2 text-small text-muted">
          <Users aria-hidden className="mt-1 size-4 flex-none" />
          {t('contrib.media.disclaimer')}
        </p>
      )}

      {photos.length > 0 && (
        <div className="mt-4">
          <h3 className="sr-only">{t('contrib.media.photos')}</h3>
          <ClientMessages namespaces={['contrib']}>
            <PhotoGallery photos={photos} />
          </ClientMessages>
        </div>
      )}

      {pins.length > 0 && (
        <div className="mt-4 flex gap-3 rounded-card border border-line bg-surface p-4" data-testid="citizen-pin">
          <span className="flex size-9 flex-none items-center justify-center rounded-full bg-accent-soft text-accent">
            <MapPin aria-hidden className="size-5" />
          </span>
          <div className="min-w-0">
            <h3 className="text-small font-semibold text-fg">{t('contrib.media.pin')}</h3>
            <p className="text-small text-muted">{t('contrib.media.pinText')}</p>
            <p className="mt-1 text-caption text-muted num">
              {t('contrib.media.pinCoords', { lat: formatNumber(pins[0].pin!.lat, lang, { maxDecimals: 5 }), lng: formatNumber(pins[0].pin!.lng, lang, { maxDecimals: 5 }) })}
            </p>
          </div>
        </div>
      )}

      {reports.length > 0 && (
        <div className="mt-4">
          <h3 className="text-small font-semibold text-muted">{t('contrib.media.reports')}</h3>
          <ul className="mt-2 flex flex-col gap-3">
            {reports.map((c) => (
              <li key={c.id} className="rounded-card border border-line bg-surface p-4" data-testid="citizen-report">
                <p className="text-small font-semibold text-fg">{t(`contrib.cat.${c.report!.category}`)}</p>
                <p className="mt-1 text-body break-words whitespace-pre-line text-fg">{c.report!.text}</p>
                <p className="mt-2 text-caption text-muted">{t('contrib.media.from', { date: formatDate(c.createdAt, lang) })}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {answered.length > 0 && (
        <div className="mt-4" data-testid="answered-reports">
          <h3 className="text-small font-semibold text-muted">{t('contrib.answer.fromReport')}</h3>
          <p className="mt-1 text-caption text-muted">{t('contrib.answer.fromReportNote')}</p>
          <ul className="mt-2 flex flex-col gap-3">
            {answered.map((r) => (
              <li key={r.id} className="rounded-card border border-line bg-surface p-3" data-testid="answered-report" data-id={r.id}>
                <ClientMessages namespaces={['contrib']}>
                  <PhotoGallery photos={[...r.photos].sort((a, b) => PHOTO_TAGS.indexOf(a.tag) - PHOTO_TAGS.indexOf(b.tag))} />
                </ClientMessages>
                <p className="mt-2 flex items-start gap-2 text-small text-fg">
                  <MessageSquareReply aria-hidden className="mt-0.5 size-4 flex-none text-muted" />
                  {t('contrib.answer.citizenSays', { date: formatDate(r.answeredAt, lang) })}
                </p>
                <Link href={openReportPath(r.id)} className="tap mt-1 inline-flex min-h-10 items-center text-small font-medium">
                  {t('contrib.answer.seeReport')}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {ownPending.length > 0 && (
        // data-dm-private: the service worker never saves a page with this (public/sw.js).
        <div className="mt-5" data-testid="own-pending" data-dm-private="">
          <h3 className="text-small font-semibold text-muted">{t('contrib.media.yours')}</h3>
          <div className="mt-2 flex flex-col gap-3">
            {ownPending.map((c) => (
              <ContributionCard key={c.id} item={c} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
