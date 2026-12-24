import { CircleCheck, ExternalLink, Images, MapPin, MapPinOff, Route, ShieldAlert, UserRound } from 'lucide-react';
import Link from 'next/link';
import { KIND_ICONS } from '@/components/contrib/ContributionCard';
import { StatusChip } from '@/components/contrib/StatusChip';
import { reasonText, siteWords } from '@/components/contrib/words';
import { ClientMessages } from '@/components/providers/ClientMessages';
import { cn } from '@/components/ui/cn';
import { PrecisionBadge } from '@/components/ui/PrecisionBadge';
import { workHeadline } from '@/components/work/WorkCard';
import { openReportPath } from '@/lib/contrib/open-report';
import { mediaPath } from '@/lib/contrib/paths';
import type { WorkSummary } from '@/lib/contrib/places';
import type { ReviewFacts } from '@/lib/contrib/review';
import type { QueueItem } from '@/lib/contrib/store';
import { formatAgo, formatDate, formatDateTime, formatNumber, toDigits } from '@/lib/format';
import { placeName, type Precision } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { placePath, workPath } from '@/lib/ids';
import { netSignup } from '@/lib/switches';
import { ModerationActions, PhotoRemove } from './ModerationActions';

function km(metres: number): number {
  return Math.round(metres / 100) / 10;
}

function osmLink(lat: number, lng: number): string {
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;
}

/**
 * One item as a moderator sees it: what was sent, about which work (or, for an open report, which
 * place and road), what the place checks say,
 * who sent it and what they sent before; then the decision. Text is shown as text, never as HTML.
 */
export async function QueueItemCard({ item, work, facts, mode }: { item: QueueItem; work: WorkSummary | null; facts: ReviewFacts | undefined; mode: 'queue' | 'published' }) {
  const { lang, t } = await getT();
  const Icon = KIND_ICONS[item.kind];
  const place = work?.place ? placeName(work.place, lang) : null;
  const placeOf = work?.place ? placeName(work.place, lang, 'of') : null;
  const reason = reasonText(item.reason, t);

  return (
    <article className="rounded-card border border-line bg-surface" data-testid="queue-item" data-id={item.id} data-kind={item.kind}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <span className="inline-flex items-center gap-2 text-small font-semibold text-fg">
          <span className="flex size-8 items-center justify-center rounded-full bg-surface-2 text-muted">
            <Icon aria-hidden className="size-4" />
          </span>
          {t(`admin.item.kind.${item.kind}`)}
          <span className="font-normal text-muted">
            {t('admin.item.number', { id: toDigits(item.id, lang) })} · <time dateTime={item.createdAt} title={formatDateTime(item.createdAt, lang)}>{t('admin.item.sent', { when: formatAgo(item.createdAt, lang) })}</time>
          </span>
        </span>
        {mode === 'published' && <StatusChip status={item.status} label={t(`contrib.status.${item.status}`)} />}
      </header>

      <div className="grid gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0">
          {item.open ? (
            <div data-testid="review-open" data-place={item.open.placeId} data-road={item.open.roadCode ?? ''}>
              <p className="text-caption font-medium text-muted">{t('admin.item.open.where')}</p>
              <p className="mt-0.5 text-body font-semibold">
                {facts?.open?.place ? <Link href={placePath(facts.open.place)}>{placeName(facts.open.place, lang)}</Link> : <span className="font-mono text-small">{item.open.placeId}</span>}
              </p>
              {item.open.roadCode && (
                <p className="mt-1 flex flex-wrap items-center gap-2 text-small text-fg">
                  <Route aria-hidden className="size-4 text-muted" />
                  <span lang="en">{facts?.open?.road?.name ?? t('admin.item.open.roadNoName')}</span>
                  <span className="font-mono text-caption text-muted">{item.open.roadCode}</span>
                </p>
              )}
              <p className="mt-1 text-caption text-muted">{t('admin.item.open.note')}</p>
              <div className="mt-3 rounded-2xl border border-line p-3" data-testid="review-open-position" data-attached={item.openPosition ? 'true' : 'false'}>
                {item.openPosition ? (
                  <>
                    <p className="flex items-center gap-2 text-small font-medium text-fg num">
                      <MapPin aria-hidden className="size-4 text-accent" />
                      {t('admin.item.open.at', { lat: formatNumber(item.openPosition.lat, lang, { maxDecimals: 5 }), lng: formatNumber(item.openPosition.lng, lang, { maxDecimals: 5 }) })}
                    </p>
                    {item.openPosition.accuracy !== null && (
                      <p className="mt-1 text-small text-muted">{t('admin.item.open.accuracy', { m: formatNumber(Math.max(1, Math.round(item.openPosition.accuracy)), lang) })}</p>
                    )}
                    {facts?.open?.position && facts.open.place && (
                      <p className={cn('mt-1.5 flex items-start gap-2 text-small', facts.open.position.inside ? 'text-fg' : 'font-medium text-st-overdue')} data-inside={facts.open.position.inside}>
                        {facts.open.position.inside ? <CircleCheck aria-hidden className="mt-0.5 size-4 flex-none text-accent" /> : <MapPinOff aria-hidden className="mt-0.5 size-4 flex-none" />}
                        {facts.open.position.inside
                          ? t('admin.item.open.inside', { place: placeName(facts.open.place, lang, 'of') })
                          : t('admin.item.open.outside', { place: placeName(facts.open.place, lang, 'of'), km: km(facts.open.position.metres) })}
                      </p>
                    )}
                    <p className="mt-1 text-caption text-muted">{t('admin.item.open.atNote')}</p>
                    <a href={osmLink(item.openPosition.lat, item.openPosition.lng)} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-10 items-center gap-1 text-small">
                      {t('admin.item.bigMap')}
                      <ExternalLink aria-hidden className="size-3.5" />
                    </a>
                  </>
                ) : (
                  <p className="text-small text-muted">{t('admin.item.open.noPosition')}</p>
                )}
              </div>
            </div>
          ) : (
            <p className="text-caption font-medium text-muted">{t('admin.item.work')}</p>
          )}
          {item.open ? null : work ? (
            <div className="mt-0.5">
              <Link href={workPath(work.anchorRecordId)} className="text-body font-semibold">
                {workHeadline(work, lang)}
              </Link>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-small text-muted">
                {place}
                <PrecisionBadge precision={work.precision as Precision} lang={lang} />
                <span className="font-mono text-caption">{item.recordId}</span>
              </div>
            </div>
          ) : (
            <p className="mt-0.5 text-small text-muted">{t('admin.item.workMissing', { id: item.recordId ?? '' })}</p>
          )}

          {item.answer && (
            <div className="mt-4 rounded-2xl border border-line p-3" data-testid="review-answer" data-report={item.answer.openReportId} data-listed={facts?.answer?.listed ? 'true' : 'false'}>
              <p className="flex items-center gap-2 text-caption font-medium text-muted">
                <Images aria-hidden className="size-4" />
                {t('admin.item.answer.report')}
              </p>
              <p className="mt-0.5 text-body font-semibold">
                <Link href={openReportPath(item.answer.openReportId)}>{t('admin.item.number', { id: toDigits(item.answer.openReportId, lang) })}</Link>
              </p>
              {facts?.answer && !facts.answer.listed && <p className="mt-1 text-small font-medium text-st-overdue">{t('admin.item.answer.reportGone')}</p>}
              {facts?.answer?.report && (
                <>
                  <p className="mt-1 text-small text-muted">
                    {[
                      facts.answer.report.open?.shows ? t(`capture.shows.${facts.answer.report.open.shows}`) : null,
                      facts.answer.road ? (facts.answer.road.name ?? t('admin.item.open.roadNoName')) : null,
                      facts.answer.place ? placeName(facts.answer.place, lang) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {facts.answer.report.photos.some((p) => !p.removed) && (
                    <ul className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4" data-testid="review-answer-photos">
                      {facts.answer.report.photos
                        .filter((p) => !p.removed)
                        .map((p) => (
                          <li key={p.mediaId}>
                            <a href={mediaPath(p.mediaId)} target="_blank" rel="noopener" className="block overflow-hidden rounded-xl bg-surface-2">
                              {/* eslint-disable-next-line @next/next/no-img-element -- the stored WebP of an approved report */}
                              <img src={mediaPath(p.mediaId, 'thumb')} alt={t(`contrib.tag.${p.tag}`)} width={p.thumbWidth} height={p.thumbHeight} loading="lazy" className="aspect-square w-full object-cover" />
                            </a>
                          </li>
                        ))}
                    </ul>
                  )}
                </>
              )}
              <p className="mt-3 text-caption font-medium text-muted">{t('admin.item.answer.others')}</p>
              {facts?.answer?.others.length ? (
                <ul className="mt-1 flex flex-col gap-1" data-testid="review-answer-others">
                  {facts.answer.others.map((o) => (
                    <li key={o.workKey} className="text-small text-fg" data-work={o.workKey} data-same={work && o.workKey === work.anchorRecordId ? 'true' : 'false'}>
                      {t('admin.item.answer.says', { n: o.count })}{' '}
                      {o.work ? <Link href={workPath(o.work.anchorRecordId)}>{workHeadline(o.work, lang)}</Link> : <span className="font-mono text-caption">{o.workKey}</span>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-small text-muted">{t('admin.item.answer.othersNone')}</p>
              )}
              <p className="mt-2 text-caption text-muted">{t('admin.item.answer.note')}</p>
            </div>
          )}

          {item.pin && (
            <div className="mt-4 rounded-2xl border border-line p-3" data-testid="review-pin">
              <p className="flex items-center gap-2 text-small font-medium text-fg num">
                <MapPin aria-hidden className="size-4 text-accent" />
                {t('admin.item.pinAt', { lat: formatNumber(item.pin.lat, lang, { maxDecimals: 5 }), lng: formatNumber(item.pin.lng, lang, { maxDecimals: 5 }), zoom: formatNumber(item.pin.zoom, lang, { maxDecimals: 1 }) })}
              </p>
              {facts?.pin?.check && place && (
                <p className={cn('mt-1.5 flex items-start gap-2 text-small', facts.pin.check.inside ? 'text-fg' : 'font-medium text-st-overdue')} data-testid="pin-check" data-inside={facts.pin.check.inside}>
                  {facts.pin.check.inside ? <CircleCheck aria-hidden className="mt-0.5 size-4 flex-none text-accent" /> : <MapPinOff aria-hidden className="mt-0.5 size-4 flex-none" />}
                  {facts.pin.check.inside ? t('admin.item.inside', { place: placeOf! }) : t('admin.item.outside', { place: placeOf!, km: km(facts.pin.check.metres) })}
                </p>
              )}
              {item.pin.accuracy !== null && (
                <p className="mt-1 text-small text-muted" data-testid="pin-here">
                  {t('admin.item.pinHere', { m: formatNumber(Math.max(1, Math.round(item.pin.accuracy)), lang) })}
                </p>
              )}
              {facts?.pin && facts.pin.fallsIn.length > 0 && (
                <p className="mt-1 text-small text-muted">{t('admin.item.fallsIn', { place: facts.pin.fallsIn.map((p) => placeName(p, lang)).join(', ') })}</p>
              )}
              <a
                href={osmLink(item.pin.lat, item.pin.lng)}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex min-h-10 items-center gap-1 text-small"
              >
                {t('admin.item.bigMap')}
                <ExternalLink aria-hidden className="size-3.5" />
              </a>
            </div>
          )}

          {item.photos.length > 0 && item.photoShows && (
            <p className="mt-4 text-small text-fg" data-testid="review-shows" data-shows={item.photoShows}>
              {t('admin.item.shows', { kind: t(`capture.shows.${item.photoShows}`) })}
              <span className="block text-caption text-muted">{t('admin.item.showsNote')}</span>
            </p>
          )}
          {item.photos.length > 0 && (
            <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="review-photos">
              {item.photos.map((p) => {
                const check = facts?.photos[p.mediaId] ?? null;
                return (
                  <li key={p.mediaId} className="flex flex-col gap-1" data-testid="review-photo" data-removed={p.removed}>
                    <a href={mediaPath(p.mediaId)} target="_blank" rel="noopener" className="block overflow-hidden rounded-xl bg-surface-2">
                      {/* eslint-disable-next-line @next/next/no-img-element -- the stored WebP, served to moderators only */}
                      <img src={mediaPath(p.mediaId, 'thumb')} alt={t(`contrib.tag.${p.tag}`)} width={p.thumbWidth} height={p.thumbHeight} loading="lazy" className={cn('aspect-square w-full object-cover', p.removed && 'opacity-40 grayscale')} />
                    </a>
                    <span className="text-caption font-medium text-fg">{t(`contrib.tag.${p.tag}`)}</span>
                    <span className="text-caption text-muted">{p.capturedAt ? t('admin.item.photoTaken', { date: formatDate(p.capturedAt, lang) }) : t('admin.item.photoNoDate')}</span>
                    <span className={cn('text-caption', check && !check.inside ? 'font-medium text-st-overdue' : 'text-muted')}>
                      {!item.photoGps[p.mediaId] ? t('admin.item.photoNoGps') : check?.inside ? t('admin.item.photoGpsInside') : check ? t('admin.item.photoGps', { km: km(check.metres) }) : t('admin.item.photoNoGps')}
                    </span>
                    {facts?.photoYes[p.mediaId] !== undefined && (
                      <span className="text-caption font-medium text-fg" data-testid="photo-yes">
                        {t('admin.item.photoYes', { m: formatNumber(facts.photoYes[p.mediaId], lang) })}
                      </span>
                    )}
                    {p.removed ? (
                      <span className="text-caption font-medium text-muted">{t('admin.item.photoRemoved')}</span>
                    ) : (
                      <ClientMessages namespaces={['admin', 'contrib']}>
                        <PhotoRemove mediaId={p.mediaId} />
                      </ClientMessages>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {item.confirm && (
            <div className="mt-4 rounded-2xl border border-line p-3" data-testid="review-confirm" data-answer={item.confirm.answer}>
              <p className="text-body font-semibold text-fg">{t('contrib.confirm.answer', { answer: t(`contrib.confirm.${item.confirm.answer}`) })}</p>
              <p className="mt-1 text-small text-fg">{t('contrib.confirm.about', { site: siteWords(item.confirm.placeKey, t) })}</p>
              {facts?.confirm && !facts.confirm.siteExists && <p className="mt-1.5 text-small font-medium text-st-overdue">{t('admin.item.confirm.siteGone')}</p>}
              {facts?.confirm?.siteExists && (
                <p className="mt-1.5 text-small text-muted">
                  {t('admin.item.confirm.tally', {
                    yes: formatNumber(facts.confirm.tally?.yes ?? 0, lang),
                    no: formatNumber(facts.confirm.tally?.no ?? 0, lang),
                    notSure: formatNumber(facts.confirm.tally?.notSure ?? 0, lang),
                  })}
                </p>
              )}
              <p className="mt-1.5 text-caption text-muted">{t('admin.item.confirm.rule')}</p>
            </div>
          )}

          {item.report && (
            <div className="mt-4 rounded-2xl border border-line p-3" data-testid="review-report">
              <p className="text-small font-semibold text-fg">{t(`contrib.cat.${item.report.category}`)}</p>
              <p className="mt-1 text-body break-words whitespace-pre-line text-fg">{item.report.text}</p>
            </div>
          )}

          {reason && <p className="mt-3 text-small text-muted">{t('admin.item.reason', { reason })}</p>}
        </div>

        <aside className="flex flex-col gap-4 lg:border-l lg:border-line lg:pl-5">
          <div>
            <p className="text-caption font-medium text-muted">{t('admin.item.from')}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-fg">
              <UserRound aria-hidden className="size-4 text-muted" />
              <span className="font-medium">{item.displayName ?? t('admin.item.anonymous')}</span>
              <span className="font-mono text-caption text-muted">{t('admin.item.device', { id: item.identityId.slice(0, 6) })}</span>
              {item.authorBlocked && (
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 text-caption font-medium text-fg" data-testid="author-blocked">
                  <ShieldAlert aria-hidden className="size-3.5" />
                  {t('admin.item.blocked')}
                </span>
              )}
            </p>
            <p className="mt-1 text-caption text-muted">{t('admin.item.history', item.authorCounts)}</p>
            {/* A deleted account's approved items move to an identity no device holds (card C12a). */}
            {mode === 'published' && item.displayName === null && netSignup() && (
              <p className="mt-1 text-caption text-muted" data-testid="author-deleted-note">
                {t('admin.item.deletedNote')}
              </p>
            )}
            {mode === 'published' && item.moderatedAt && (
              <p className="mt-1 text-caption text-muted">{t('admin.item.decided', { who: item.moderatedBy ?? '—', when: formatAgo(item.moderatedAt, lang) })}</p>
            )}
          </div>
          <ClientMessages namespaces={['admin', 'contrib']}>
            <ModerationActions contributionId={item.id} identityId={item.identityId} mode={mode} authorBlocked={item.authorBlocked} />
          </ClientMessages>
        </aside>
      </div>
    </article>
  );
}
