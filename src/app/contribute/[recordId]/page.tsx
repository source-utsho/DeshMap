// /contribute/[recordId] — add a photo set, the site's pin or a report to a work (docs/SPEC.md §8).
// Everything sent is pending until a moderator approves it. Owner: the contributions session.
//
// While people's posts are on (network step 3, C66, C67) the pin and the site check are what is left, still
// without an account. An address of the old photo or report form says what those are now, with the way to post.

import { ArrowLeft, Ban, KeyRound, UserRound } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ContributeForms, type ContributeKind } from '@/components/contrib/ContributeForms';
import { PostButton } from '@/components/posts/PostButton';
import { ClientMessages } from '@/components/providers/ClientMessages';
import { PageFrame } from '@/components/shell/PageFrame';
import { EmptyState } from '@/components/ui/EmptyState';
import { PrecisionBadge } from '@/components/ui/PrecisionBadge';
import { StageChip } from '@/components/ui/StageChip';
import { workHeadline } from '@/components/work/WorkCard';
import { currentViewer } from '@/lib/auth/viewer';
import { defaultPhotoTag, takenWithPosts } from '@/lib/contrib/rules';
import { getPlace, getPlaceOutline, getWork, type GeoJsonGeometry } from '@/lib/data';
import { placeName } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { workPath } from '@/lib/ids';
import type { BBox } from '@/lib/map/config';
import { basemapTileUrl } from '@/lib/map/config';
import { postsLive } from '@/lib/posts/live';
import { drawnFor } from '@/lib/posts/mark';
import { photoLimits } from '@/lib/posts/settings';
import { mapFontFamilies } from '../../fonts';

type Props = { params: Promise<{ recordId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t('contrib.page.title'), robots: { index: false } };
}

const KINDS: readonly ContributeKind[] = ['photos', 'pin', 'report', 'confirm'];

/** A small box round a known point, so the map opens on it rather than on a whole district. */
function boxAround([lng, lat]: [number, number], d = 0.004): BBox {
  return [lng - d, lat - d, lng + d, lat + d];
}

export default async function ContributePage({ params, searchParams }: Props) {
  const [{ recordId }, query] = await Promise.all([params, searchParams]);
  const { lang, t } = await getT();
  const work = await getWork(recordId);
  if (!work) notFound();
  const asked = typeof query.add === 'string' && (KINDS as readonly string[]).includes(query.add) ? (query.add as ContributeKind) : null;
  const posts = postsLive();
  const closed = posts && asked !== null && !takenWithPosts(asked);

  const viewer = await currentViewer();
  const blocked = viewer.identityBlocked || Boolean(viewer.account?.blocked);

  // The map opens on the most precise place the records give, with its outline: never a pin on its centre.
  const best = work.trail.at(-1) ?? null;
  const [detail, outline] = best
    ? await Promise.all([getPlace(best.placeId), getPlaceOutline(best.placeId, best.tier === 'union' || best.tier === 'pourashava' ? 'full' : 'z9')])
    : [null, null];
  const known = work.places.map((p) => p.geometry).filter((g): g is GeoJsonGeometry => g !== null);
  const point = known.find((g) => g.type === 'Point')?.coordinates as [number, number] | undefined;
  const bbox = point ? boxAround(point) : (detail?.bbox ?? null);

  return (
    <PageFrame>
      <Link href={workPath(work.recordId)} className="tap -ml-1 inline-flex items-center gap-1.5 text-small font-medium no-underline">
        <ArrowLeft aria-hidden className="size-4" />
        {t('contrib.page.back')}
      </Link>
      <h1 className="mt-2 text-page font-bold text-fg">{t('contrib.page.title')}</h1>

      {/* The title's link covers the whole card (the clamped title alone was 20 px tall; review round 6). */}
      <section className="relative mt-4 rounded-card border border-line bg-surface p-4" aria-label={t('contrib.pin.recordsSay')} data-testid="contribute-work">
        <p className="clamp-2 text-card font-semibold text-fg">
          <Link href={workPath(work.recordId)} className="text-fg no-underline after:absolute after:inset-0 after:rounded-card after:content-[''] hover:underline" data-testid="contribute-work-link">
            {workHeadline(work.card, lang)}
          </Link>
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-small text-muted">
          {work.card.place && <span>{placeName(work.card.place, lang)}</span>}
          <PrecisionBadge precision={work.bestPrecision} lang={lang} />
          <StageChip stage={work.card.stage} lang={lang} planStale={work.card.planStale} />
        </div>
      </section>

      {closed && !blocked && (
        <section aria-label={t('compose.post.button')} className="mt-4 rounded-card border border-line bg-surface-2/60 p-4" data-testid="closed-form">
          <p className="text-body text-fg">{t('compose.closed.form')}</p>
          <PostButton
            page={{ kind: 'work', id: work.recordId, name: workHeadline(work.card, lang) }}
            member={drawnFor(viewer.account)}
            limits={photoLimits()}
            label={t('compose.post.button')}
            lead={t('compose.lead.post')}
            className="mt-3 w-full sm:w-auto"
          />
          <p className="mt-4 text-small text-muted">{t('compose.entry.map')}</p>
        </section>
      )}

      <div className="mt-6">
        {blocked ? (
          <EmptyState icon={Ban} title={t('contrib.page.blocked')} />
        ) : (
          <ClientMessages namespaces={['contrib']}>
            <ContributeForms
              recordId={work.recordId}
              initial={closed ? null : asked}
              defaultTag={defaultPhotoTag(work.card.stage)}
              map={{ tiles: basemapTileUrl(), fonts: mapFontFamilies, bbox, outline, known }}
              sites={work.places.flatMap((p) => (p.placeKey ? [p.placeKey] : []))}
              posts={posts}
            />
          </ClientMessages>
        )}
      </div>

      <p className="mt-6 flex items-center gap-2 text-small text-muted" data-testid="sender">
        {viewer.account ? <UserRound aria-hidden className="size-4 flex-none" /> : <KeyRound aria-hidden className="size-4 flex-none" />}
        <span>
          {viewer.account ? t('contrib.page.signedInAs', { name: viewer.account.displayName }) : t('contrib.page.anonymous')}{' '}
          {!viewer.account && <Link href="/me">{t('contrib.page.signIn')}</Link>}
        </span>
      </p>
    </PageFrame>
  );
}
