// /me — sign in with a passkey (display name only), the passkeys of the account, and everything
// this person has sent with where it stands (docs/SPEC.md §8: authors see their own pending items).
// Language and colours too. Owner: the contributions session. With the sign-up switch on (network
// step 2, B17, B18) the passkeys are shown with the account's emails, numbers and Facebook as one
// list of ways to sign in: masked, the full address or number never reaches the page. With posts on
// (network step 3, C27) it begins with what the member has posted and commented.

import { ArrowDown, BellRing, Inbox, ShieldAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AccountPanel } from '@/components/contrib/AccountPanel';
import { ContributionCard } from '@/components/contrib/ContributionCard';
import { WithdrawButton } from '@/components/contrib/WithdrawButton';
import { AreaRow } from '@/components/join/AreaRow';
import { DeleteAccount } from '@/components/join/DeleteAccount';
import { PositionRow } from '@/components/join/PositionRow';
import { MyPosts } from '@/components/posts/MyPostsLazy';
import { ClientMessages } from '@/components/providers/ClientMessages';
import { PageFrame } from '@/components/shell/PageFrame';
import { buttonClass } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { LanguageSwitch } from '@/components/ui/LanguageSwitch';
import { ThemeSwitch } from '@/components/ui/ThemeSwitch';
import { listPasskeys } from '@/lib/auth/accounts';
import { areaOf, hereOf } from '@/lib/auth/area';
import { positionInfo } from '@/lib/auth/position';
import { signupLive, waysSetUp } from '@/lib/auth/send';
import { authorOf, currentViewer } from '@/lib/auth/viewer';
import { MAX_WAYS, waysOf } from '@/lib/auth/ways';
import { workSummaries } from '@/lib/contrib/places';
import type { ContributionKind } from '@/lib/contrib/rules';
import { listOwn } from '@/lib/contrib/store';
import { getT, getThemeChoice } from '@/lib/i18n/server';
import { myPosts } from '@/lib/posts/items';
import { postsLive } from '@/lib/posts/live';
import { netSignup } from '@/lib/switches';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t('contrib.me.title'), robots: { index: false } };
}

export default async function MePage() {
  const { lang, t } = await getT();
  const viewer = await currentViewer();
  const member = viewer.account && netSignup() ? viewer.account : null;
  const [passkeys, items, ways, area, here, position, own] = await Promise.all([
    viewer.account ? listPasskeys(viewer.account.accountId) : Promise.resolve([]),
    listOwn(authorOf(viewer)),
    member ? waysOf(member.accountId) : Promise.resolve(null),
    // The area and the position rows (C11 c): the area's names, whether "here" is on and its
    // place, and only when the position was last sent, never the position itself.
    member ? areaOf(member.accountId) : Promise.resolve(null),
    member ? hereOf(member.accountId) : Promise.resolve(null),
    member ? positionInfo(member.accountId) : Promise.resolve(null),
    // Network step 3 (C27): what they posted and commented, and what they were told. Null while posts are off.
    member ? myPosts(member.accountId, { lang, t }) : Promise.resolve(null),
  ]);
  const works = await workSummaries(items.flatMap((i) => (i.recordId ? [i.recordId] : [])));
  const blocked = viewer.identityBlocked || Boolean(viewer.account?.blocked);

  // With posts on, only what there is: pins and site checks, which are sent as ever, and the rest, from before (C65, C66).
  const forMap = (kind: ContributionKind) => kind === 'pin' || kind === 'confirm';
  const sent = postsLive()
    ? [
        { id: 'map-h', title: t('posts.mine.map'), items: items.filter((i) => forMap(i.kind)) },
        { id: 'before-h', title: t('posts.mine.before'), items: items.filter((i) => !forMap(i.kind)) },
      ].filter((list) => list.items.length > 0)
    : [{ id: 'mine-h', title: viewer.account ? t('contrib.me.mine') : t('contrib.me.mineDevice'), items }];

  return (
    <PageFrame isMyPage>
      <h1 className="text-page font-bold text-fg">{t('contrib.me.title')}</h1>

      {(own || (member && postsLive())) && (
        // First, because it is what the mark on every screen leads to; the account is one tap down.
        <section aria-labelledby="posts-h" className="mt-1 mb-8" data-testid="my-posts">
          <a href="#account" className="inline-flex min-h-11 items-center gap-1.5 text-small" data-testid="me-to-account">
            <ArrowDown aria-hidden className="size-4" />
            {t('posts.mine.settings')}
          </a>
          <h2 id="posts-h" tabIndex={-1} className="mt-3 mb-3 scroll-mt-20 text-title font-semibold text-fg">
            {t('posts.mine.title')}
          </h2>
          {own ? (
            <ClientMessages namespaces={['posts']}>
              <MyPosts {...own} />
            </ClientMessages>
          ) : (
            <p role="note" className="rounded-card border border-dashed border-line px-4 py-5 text-center text-body text-fg" data-testid="my-posts-failed">
              {t('posts.mine.failed')}
            </p>
          )}
        </section>
      )}

      <section id="account" aria-labelledby="account-h" className="mt-5 scroll-mt-20 rounded-card border border-line bg-surface p-4 sm:p-5">
        <h2 id="account-h" className="mb-3 text-small font-semibold tracking-normal text-muted">
          {t('contrib.me.account')}
        </h2>
        {/* The join words too for a member: WaysPanel's "Add Facebook" is the sheet's own button. */}
        <ClientMessages namespaces={member ? ['contrib', 'join'] : ['contrib']}>
          <AccountPanel
            account={viewer.account ? { displayName: viewer.account.displayName } : null}
            passkeys={passkeys.map((p) => ({ credentialId: p.credentialId, deviceType: p.deviceType, createdAt: p.createdAt, lastUsedAt: p.lastUsedAt }))}
            join={!viewer.account && signupLive() ? { lead: t('join.entry.lead'), button: t('join.entry.button') } : undefined}
            ways={
              member && ways
                ? {
                    // The masked column only (B17): never the locked detail or the mark.
                    ways: ways.map((w) => ({ wayId: w.wayId, way: w.way, masked: w.masked, createdAt: w.createdAt, lastUsedAt: w.lastUsedAt })),
                    setUp: waysSetUp(),
                    max: MAX_WAYS,
                    blocked: member.blocked,
                  }
                : undefined
            }
          />
        </ClientMessages>
      </section>

      {member && here && (
        // The area (the sheet's chooser, loaded on a press) with "Keep my area where I am", then the
        // stored position: whether there is one and when it was sent, never where (B34).
        <ClientMessages namespaces={['contrib', 'join']}>
          <section aria-labelledby="area-h" className="mt-4 rounded-card border border-line bg-surface p-4 sm:p-5" data-testid="me-area">
            <h2 id="area-h" className="mb-3 text-small font-semibold tracking-normal text-muted">
              {t('contrib.me.area')}
            </h2>
            <AreaRow
              area={area ? { placeId: area.placeId, tier: area.tier, nameBn: area.nameBn, nameEn: area.nameEn } : null}
              here={{ on: here.on, place: here.place ? { placeId: here.place.placeId, tier: here.place.tier, nameBn: here.place.nameBn, nameEn: here.place.nameEn } : null }}
            />
          </section>
          <section aria-labelledby="position-h" className="mt-4 rounded-card border border-line bg-surface p-4 sm:p-5" data-testid="me-position">
            <h2 id="position-h" className="mb-3 text-small font-semibold tracking-normal text-muted">
              {t('contrib.me.position')}
            </h2>
            <PositionRow sentAt={position?.sentAt ?? null} />
          </section>
        </ClientMessages>
      )}

      {blocked && (
        <p className="mt-4 flex gap-2 rounded-card border border-line bg-surface-2 p-3 text-small text-fg" role="note">
          <ShieldAlert aria-hidden className="mt-0.5 size-5 flex-none text-muted" />
          {t('contrib.me.blocked')}
        </p>
      )}

      {sent.map(({ id, title, items }) => (
        <section key={id} aria-labelledby={id} className="mt-8" data-testid="my-contributions">
          <h2 id={id} className="text-title font-semibold text-fg">
            {title}
          </h2>
          {items.length === 0 ? (
            <EmptyState icon={Inbox} title={t('contrib.me.mineEmpty')} className="mt-3" />
          ) : (
            <ClientMessages namespaces={['contrib']}>
              <ul className="mt-3 flex flex-col gap-3">
                {items.map((item) => (
                  <li key={item.id}>
                    <ContributionCard item={item} work={(item.recordId ? works.get(item.recordId) : null) ?? null} actions={item.status === 'pending' ? <WithdrawButton id={item.id} /> : undefined} />
                  </li>
                ))}
              </ul>
            </ClientMessages>
          )}
        </section>
      ))}

      <section aria-labelledby="settings-h" className="mt-8">
        <h2 id="settings-h" className="text-title font-semibold text-fg">
          {t('contrib.me.settings')}
        </h2>
        <div className="mt-3 flex flex-wrap gap-3">
          <LanguageSwitch />
          <ThemeSwitch serverChoice={await getThemeChoice()} />
        </div>
        {/* Follows and alerts live on /following (the follow feature); this is the way there from the account. */}
        <Link href="/following" className={buttonClass('soft', 'mt-4 min-h-11 px-4 text-small no-underline')} data-testid="me-following">
          <BellRing aria-hidden className="size-4" />
          {t('follow.page.title')} · {t('follow.alerts.title')}
        </Link>
      </section>

      {/*
        Card C12 part b (switch on): "অ্যাকাউন্ট মুছুন / Delete account", last on the page. Signed
        out, the same place says once that an account was just deleted (/me#account-deleted).
      */}
      {netSignup() && (
        <DeleteAccount
          signedIn={Boolean(member)}
          // The account's own block only: deleteAccount refuses the marks for joining again only
          // when the account is blocked, not when this device is (fix round of C12b, point 2).
          blocked={Boolean(member?.blocked)}
          words={{ heading: t('join.delete.heading'), lead: t('join.delete.lead'), button: t('join.delete.button'), done: t('join.delete.done'), maybe: t('join.delete.done.maybe') }}
        />
      )}
    </PageFrame>
  );
}
