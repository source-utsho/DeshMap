'use client';

// One followed place, work, firm or office on /following, with what is new in it. Presentational: the
// data comes from FollowingView (src/lib/follow/view.ts).

import { ArrowRight, BellOff, HardHat, Landmark, MapPin, SearchX } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { IconButton } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { WorkCardSkeleton } from '@/components/ui/Skeleton';
import { WorkCard, workHeadline } from '@/components/work/WorkCard';
import type { NewsCard } from '@/lib/follow/api';
import type { DisplayItem } from '@/lib/follow/view';
import { formatDate, formatNumber } from '@/lib/format';
import { isStageKey, placeName, stageLabel } from '@/lib/i18n';
import { firmPath, officePath, placePath } from '@/lib/ids';

interface ItemProps {
  item: DisplayItem;
  onUnfollow: (item: DisplayItem, name: string) => void;
}

/** The accent "New" mark and what is new; the words run on after the mark as one sentence. */
function NewsLine({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <p className="text-small leading-7 font-medium text-fg" data-testid="news-line">
      <span className="mr-2 inline-block rounded-full bg-accent px-2 align-[0.0625rem] text-caption leading-6 font-semibold text-on-accent">{t('follow.news.new')}</span>
      {children}
    </p>
  );
}

function Unfollow({ name, onClick }: { name: string; onClick: () => void }) {
  const { t } = useI18n();
  return (
    <IconButton label={t('follow.item.unfollow', { name })} onClick={onClick} className="-my-1.5 -mr-2 text-muted" data-testid="unfollow">
      <BellOff aria-hidden className="size-5" />
    </IconButton>
  );
}

function NewsCards({ news, more }: { news: NewsCard[]; more: number }) {
  const { lang, t } = useI18n();
  return (
    <>
      <ul className="mt-3 flex flex-col gap-2">
        {news.map((n) => (
          <li key={n.itemId}>
            <WorkCard work={n.card} lang={lang} />
          </li>
        ))}
      </ul>
      {more > 0 && <p className="mt-2 text-small text-muted">{t('follow.news.more', { n: more })}</p>}
    </>
  );
}

/** The frame every followed item shares: a quiet well, its header, then what is in it. */
function Well({ testId, kind, id, isNew, children }: { testId: string; kind: string; id: string; isNew: boolean; children: ReactNode }) {
  return (
    <article
      data-testid={testId}
      data-follow-kind={kind}
      data-follow-id={id}
      data-new={isNew ? '' : undefined}
      className={cn('rounded-card border bg-surface-2/60 p-3', isNew ? 'border-accent/40' : 'border-line')}
    >
      {children}
    </article>
  );
}

function Header({ icon, title, href, sub, onUnfollow, name }: { icon: ReactNode; title: string; href: string; sub?: ReactNode; onUnfollow: () => void; name: string }) {
  return (
    <div className="flex items-start gap-3 px-1">
      <span className="mt-0.5 flex size-9 flex-none items-center justify-center rounded-full bg-surface text-accent">{icon}</span>
      <div className="min-w-0 flex-1">
        <h3 className="text-card font-semibold text-fg">
          <Link href={href} className="text-fg no-underline hover:underline">
            {title}
          </Link>
        </h3>
        {sub && <p className="text-small text-muted">{sub}</p>}
      </div>
      <Unfollow name={name} onClick={onUnfollow} />
    </div>
  );
}

function SeeAll({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="tap mt-2 inline-flex items-center gap-1.5 px-1 text-small font-medium">
      {children}
      <ArrowRight aria-hidden className="size-4" />
    </Link>
  );
}

export function FollowedPlace({ item, onUnfollow }: ItemProps) {
  const { lang, t } = useI18n();
  if (item.kind !== 'place' || !item.found) return null;
  const name = placeName(item.place, lang);
  const href = placePath(item.place);
  const open = item.openCapped ? `${formatNumber(item.openTenders, lang)}+` : item.openTenders;
  return (
    <Well testId="followed-place" kind="place" id={item.id} isNew={item.newCount > 0}>
      <Header
        icon={<MapPin aria-hidden className="size-5" />}
        title={name}
        href={href}
        sub={t('follow.place.open', { n: open })}
        name={name}
        onUnfollow={() => onUnfollow(item, name)}
      />
      {item.newCount > 0 && (
        <div className="mt-3 px-1">
          <NewsLine>{t('follow.news.tenders', { n: item.newCount })}</NewsLine>
        </div>
      )}
      {item.newCount > 0 && <NewsCards news={item.news} more={item.newCount - item.news.length} />}
      {item.openTenders > 0 && <SeeAll href={`${href}?stage=tender_open`}>{t('follow.place.see')}</SeeAll>}
    </Well>
  );
}

export function FollowedFirm({ item, onUnfollow }: ItemProps) {
  const { t } = useI18n();
  if (item.kind !== 'firm' || !item.found) return null;
  const href = firmPath(item.firm.firmId);
  return (
    <Well testId="followed-firm" kind="firm" id={item.id} isNew={item.newCount > 0}>
      <Header
        icon={<HardHat aria-hidden className="size-5" />}
        title={item.firm.name}
        href={href}
        sub={t('follow.firm.contracts', { n: item.firm.nContracts })}
        name={item.firm.name}
        onUnfollow={() => onUnfollow(item, item.firm.name)}
      />
      {item.newCount > 0 && (
        <div className="mt-3 px-1">
          <NewsLine>{t('follow.news.contracts', { n: item.newCount })}</NewsLine>
        </div>
      )}
      {item.newCount > 0 && <NewsCards news={item.news} more={item.newCount - item.news.length} />}
      <SeeAll href={href}>{t('follow.firm.see')}</SeeAll>
    </Well>
  );
}

/** A followed office: its new tenders and newly signed contracts of the last 180 days (A19). */
export function FollowedOffice({ item, onUnfollow }: ItemProps) {
  const { t } = useI18n();
  if (item.kind !== 'office' || !item.found) return null;
  const href = officePath(item.office.officeId);
  const tenders = item.newTenders > 0 ? t('follow.news.tenders', { n: item.newTenders }) : null;
  const contracts = item.newContracts > 0 ? t('follow.news.contracts', { n: item.newContracts }) : null;
  return (
    <Well testId="followed-office" kind="office" id={item.id} isNew={item.newCount > 0}>
      <Header
        icon={<Landmark aria-hidden className="size-5" />}
        title={item.office.name}
        href={href}
        sub={t('follow.office.works', { n: item.office.nWorks })}
        name={item.office.name}
        onUnfollow={() => onUnfollow(item, item.office.name)}
      />
      {item.newCount > 0 && (
        <div className="mt-3 px-1">
          <NewsLine>{tenders && contracts ? t('follow.news.both', { tenders, contracts }) : (tenders ?? contracts)}</NewsLine>
        </div>
      )}
      {item.newCount > 0 && <NewsCards news={item.news} more={item.newCount - item.news.length} />}
      <SeeAll href={href}>{t('follow.office.see')}</SeeAll>
    </Well>
  );
}

export function FollowedWork({ item, onUnfollow }: ItemProps) {
  const { lang, t } = useI18n();
  if (item.kind !== 'work' || !item.found) return null;
  const name = workHeadline(item.card, lang);
  const change = item.stageNews;
  const from = change?.from && isStageKey(change.from) ? stageLabel(change.from, lang) : null;
  const to = change && isStageKey(change.to) ? stageLabel(change.to, lang) : null;
  return (
    <Well testId="followed-work" kind="work" id={item.id} isNew={!!to}>
      <div className="mb-2 flex items-center gap-2 pl-1">
        <div className="min-w-0 flex-1">
          {to ? (
            <NewsLine>{from ? t('follow.news.stage', { from, to }) : t('follow.news.stageNow', { to })}</NewsLine>
          ) : (
            <p className="text-small text-muted">{t('follow.item.since', { when: formatDate(item.since, lang) })}</p>
          )}
        </div>
        <Unfollow name={name} onClick={() => onUnfollow(item, name)} />
      </div>
      <WorkCard work={item.card} lang={lang} />
    </Well>
  );
}

/** A followed item that is no longer in the data (a rebuild changed it): say so, offer to let go. */
export function FollowedMissing({ item, onUnfollow }: ItemProps) {
  const { t } = useI18n();
  return (
    <Well testId="followed-missing" kind={item.kind} id={item.id} isNew={false}>
      <div className="flex items-center gap-3 px-1">
        <span className="flex size-9 flex-none items-center justify-center rounded-full bg-surface text-muted">
          <SearchX aria-hidden className="size-5" />
        </span>
        <p className="min-w-0 flex-1 text-small text-muted">
          {t('follow.item.gone')} <span className="font-mono text-caption">{item.id}</span>
        </p>
        <Unfollow name={item.id} onClick={() => onUnfollow(item, item.id)} />
      </div>
    </Well>
  );
}

/** Before the first answer: the shape of what is coming, so nothing jumps. */
export function FollowedSkeleton({ kind }: { kind: DisplayItem['kind'] }) {
  if (kind === 'work') {
    return (
      <div aria-hidden className="rounded-card border border-line bg-surface-2/60 p-3">
        <div className="mb-2 flex h-9 items-center pl-1">
          <span className="dm-skeleton block h-4 w-6/12" />
        </div>
        <WorkCardSkeleton />
      </div>
    );
  }
  return (
    <div aria-hidden className="flex items-center gap-3 rounded-card border border-line bg-surface-2/60 p-3">
      <span className="dm-skeleton block size-9 flex-none rounded-full" />
      <span className="flex-1">
        <span className="dm-skeleton block h-5 w-7/12" />
        <span className="dm-skeleton mt-2 block h-4 w-5/12" />
      </span>
    </div>
  );
}
