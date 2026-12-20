// The place page's "Open reports from citizens" (docs/SPEC.md §4): the newest approved open reports
// sent for this union, pourashava or city corporation, each a link to its own page. Open reports
// belong to these places only (src/lib/contrib/open-report.ts), so other tiers show nothing; so does
// a place with none. They are listed, never drawn, and never counted in the place's figures.

import { Images, Users } from 'lucide-react';
import Link from 'next/link';
import { mediaPath } from '@/lib/contrib/paths';
import { isAreaPlaceId, openReportPath } from '@/lib/contrib/open-report';
import { openReportsOfPlace } from '@/lib/data/open-reports';
import { formatCount, formatDate } from '@/lib/format';
import { getT } from '@/lib/i18n/server';

export async function PlaceOpenReports({ placeId }: { placeId: string }) {
  if (!isAreaPlaceId(placeId)) return null;
  const { items, total } = await openReportsOfPlace(placeId);
  if (!items.length) return null;
  const { lang, t } = await getT();

  return (
    <section aria-labelledby="open-reports-h" data-testid="place-open-reports" data-total={total}>
      <h2 id="open-reports-h" className="text-title font-semibold text-fg">
        {t('place.openReports.heading')}
      </h2>
      <p className="mt-1 flex gap-2 text-small text-muted">
        <Users aria-hidden className="mt-1 size-4 flex-none" />
        {t('place.openReports.note')}
      </p>
      <ul className="mt-3 flex flex-col gap-2">
        {items.map((r) => (
          <li key={r.id}>
            <Link href={openReportPath(r.id)} className="pressable flex min-h-16 items-center gap-3 rounded-card border border-line bg-surface p-2 no-underline" data-testid="place-open-report">
              {/* eslint-disable-next-line @next/next/no-img-element -- our own thumbnail route, already small */}
              <img src={mediaPath(r.photo.mediaId, 'thumb')} alt="" width={r.photo.thumbWidth} height={r.photo.thumbHeight} loading="lazy" className="size-14 flex-none rounded-xl bg-surface-2 object-cover" />
              <span className="min-w-0">
                <span className="block text-small font-semibold text-fg">{r.shows ? t(`capture.shows.${r.shows}`) : t('place.openReports.photos')}</span>
                {r.road && (
                  <span className="block truncate text-caption text-muted" lang={r.road.name ? 'en' : undefined}>
                    {r.road.name ?? t('contrib.open.roadNoName')}
                  </span>
                )}
                <span className="block text-caption text-muted">{formatDate(r.approvedAt.slice(0, 10), lang)}</span>
              </span>
              <Images aria-hidden className="ml-auto size-4 flex-none text-muted" />
            </Link>
          </li>
        ))}
      </ul>
      {total > items.length && <p className="mt-2 text-caption text-muted">{t('place.openReports.more', { n: formatCount(total, lang) })}</p>}
    </section>
  );
}
