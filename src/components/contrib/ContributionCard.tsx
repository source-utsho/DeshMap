import { Camera, Images, MapPin, MapPinCheck, MessageSquareReply, MessageSquareText, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import { PrecisionBadge } from '@/components/ui/PrecisionBadge';
import { workHeadline } from '@/components/work/WorkCard';
import type { WorkSummary } from '@/lib/contrib/places';
import { openReportPath } from '@/lib/contrib/open-report';
import { mediaPath } from '@/lib/contrib/paths';
import type { ContributionKind } from '@/lib/contrib/rules';
import type { Contribution } from '@/lib/contrib/store';
import { formatDate, formatNumber } from '@/lib/format';
import { placeName, type Precision } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { workPath } from '@/lib/ids';
import { StatusChip } from './StatusChip';
import { reasonText, siteWords } from './words';

export const KIND_ICONS: Record<ContributionKind, LucideIcon> = { pin: MapPin, photos: Camera, report: MessageSquareText, confirm: MapPinCheck, open: Images, answer: MessageSquareReply };

export interface ContributionCardProps {
  item: Contribution;
  /** The work it is about, when the list mixes works (/me). */
  work?: WorkSummary | null;
  /** Shown at the bottom right (the author's "take back"). */
  actions?: ReactNode;
  className?: string;
}

/**
 * One contribution as its author sees it: what it is, where it stands (and why, when it was not
 * published), and what was sent. Text is rendered as text (React escapes it), keeping line breaks.
 */
export async function ContributionCard({ item, work, actions, className }: ContributionCardProps) {
  const { lang, t } = await getT();
  const Icon = KIND_ICONS[item.kind];
  const reason = reasonText(item.reason, t);
  return (
    <article data-testid="contribution" data-id={item.id} data-kind={item.kind} data-status={item.status} className={cn('rounded-card border border-line bg-surface p-4', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-small font-semibold text-fg">
          <span className="flex size-8 items-center justify-center rounded-full bg-surface-2 text-muted">
            <Icon aria-hidden className="size-4" />
          </span>
          {t(`contrib.kind.${item.kind}`)}
          <span className="font-normal text-muted">· {formatDate(item.createdAt, lang)}</span>
        </span>
        <StatusChip status={item.status} label={t(`contrib.status.${item.status}`)} />
      </div>

      {work && (
        <p className="mt-3 text-small">
          <Link href={workPath(work.anchorRecordId)} className="font-medium">
            {workHeadline(work, lang)}
          </Link>
          {work.place && (
            <span className="mt-1 flex flex-wrap items-center gap-2 text-caption text-muted">
              {placeName(work.place, lang)}
              <PrecisionBadge precision={work.precision as Precision} lang={lang} />
            </span>
          )}
        </p>
      )}

      {item.open && (
        <p className="mt-3 text-small" data-testid="contribution-open">
          {item.open.shows && <span className="block font-medium text-fg">{t('contrib.open.shows', { kind: t(`capture.shows.${item.open.shows}`) })}</span>}
          <Link href={openReportPath(item.id)} className="font-medium">
            {t('contrib.open.see')}
          </Link>
        </p>
      )}
      {item.answer && (
        <p className="mt-3 text-small" data-testid="contribution-answer">
          <span className="block text-fg">{t('contrib.answer.yours')}</span>
          <Link href={openReportPath(item.answer.openReportId)} className="font-medium">
            {t('contrib.answer.seeReport')}
          </Link>
        </p>
      )}
      {item.report && (
        <div className="mt-3">
          <p className="text-small font-medium text-fg">{t(`contrib.cat.${item.report.category}`)}</p>
          <p className="mt-1 text-small break-words whitespace-pre-line text-fg">{item.report.text}</p>
        </div>
      )}
      {item.pin && (
        <p className="mt-3 text-small text-muted">
          {t('contrib.media.pinCoords', { lat: formatNumber(item.pin.lat, lang, { maxDecimals: 5 }), lng: formatNumber(item.pin.lng, lang, { maxDecimals: 5 }) })}
          {item.pin.accuracy !== null && <span className="block">{t('contrib.media.pinHere', { m: formatNumber(Math.max(1, Math.round(item.pin.accuracy)), lang) })}</span>}
        </p>
      )}
      {item.confirm && (
        <div className="mt-3" data-testid="contribution-confirm">
          <p className="text-small font-medium text-fg">{t('contrib.confirm.answer', { answer: t(`contrib.confirm.${item.confirm.answer}`) })}</p>
          <p className="mt-0.5 text-caption text-muted">{t('contrib.confirm.about', { site: siteWords(item.confirm.placeKey, t) })}</p>
        </div>
      )}
      {item.photos.length > 0 && (
        <ul className="mt-3 grid grid-cols-4 gap-2">
          {item.photos.map((p) => (
            <li key={p.mediaId} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- already a sized WebP; the image optimizer would only copy it */}
              <img
                src={mediaPath(p.mediaId, 'thumb')}
                alt={t(`contrib.tag.${p.tag}`)}
                width={p.thumbWidth}
                height={p.thumbHeight}
                loading="lazy"
                decoding="async"
                className={cn('aspect-square w-full rounded-lg bg-surface-2 object-cover', p.removed && 'opacity-40 grayscale')}
              />
              <span className="mt-1 block truncate text-caption text-muted">{t(`contrib.tag.short.${p.tag}`)}</span>
            </li>
          ))}
        </ul>
      )}

      {(reason || actions || item.status === 'pending') && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          {reason ? (
            <p className="text-small text-muted">{t('contrib.status.reason', { reason })}</p>
          ) : item.status === 'pending' ? (
            <p className="text-caption text-muted">{t('contrib.status.onlyYou')}</p>
          ) : (
            <span />
          )}
          {actions}
        </div>
      )}
    </article>
  );
}
