// /me — sign in with a passkey (display name only), the passkeys of the account, and everything
// this person has sent with where it stands (docs/SPEC.md §8: authors see their own pending items).
// Language and colours too. Owner: the contributions session. With the sign-up switch on (network
// step 2, B17, B18) the passkeys are shown with the account's emails, numbers and Facebook as one
// list of ways to sign in: masked, the full address or number never reaches the page.

import { BellRing, Inbox, ShieldAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AccountPanel } from '@/components/contrib/AccountPanel';
import { ContributionCard } from '@/components/contrib/ContributionCard';
import { WithdrawButton } from '@/components/contrib/WithdrawButton';
import { DeleteAccount } from '@/components/join/DeleteAccount';
import { ClientMessages } from '@/components/providers/ClientMessages';
import { PageFrame } from '@/components/shell/PageFrame';
import { buttonClass } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { LanguageSwitch } from '@/components/ui/LanguageSwitch';
import { ThemeSwitch } from '@/components/ui/ThemeSwitch';
import { listPasskeys } from '@/lib/auth/accounts';
import { signupLive, waysSetUp } from '@/lib/auth/send';
import { authorOf, currentViewer } from '@/lib/auth/viewer';
import { MAX_WAYS, waysOf } from '@/lib/auth/ways';
import { workSummaries } from '@/lib/contrib/places';
import { listOwn } from '@/lib/contrib/store';
import { getT, getThemeChoice } from '@/lib/i18n/server';
import { netSignup } from '@/lib/switches';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t('contrib.me.title'), robots: { index: false } };
}

export default async function MePage() {
  const { t } = await getT();
  const viewer = await currentViewer();
  const member = viewer.account && netSignup() ? viewer.account : null;
  const [passkeys, items, ways] = await Promise.all([
    viewer.account ? listPasskeys(viewer.account.accountId) : Promise.resolve([]),
    listOwn(authorOf(viewer)),
    member ? waysOf(member.accountId) : Promise.resolve(null),
  ]);
  const works = await workSummaries(items.flatMap((i) => (i.recordId ? [i.recordId] : [])));
  const blocked = viewer.identityBlocked || Boolean(viewer.account?.blocked);

  return (
    <PageFrame>
      <h1 className="text-page font-bold text-fg">{t('contrib.me.title')}</h1>

      <section aria-labelledby="account-h" className="mt-5 rounded-card border border-line bg-surface p-4 sm:p-5">
        <h2 id="account-h" className="mb-3 text-small font-semibold tracking-normal text-muted">
          {t('contrib.me.account')}
        </h2>
        <ClientMessages namespaces={['contrib']}>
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

      {/*
        Seam for card C11 part c (switch on, signed in): the area row (AreaStep's chooser and the
        "Keep my area" switch, HereToggle) and the "position stored, last sent …" row with its
        delete button (PositionRow) go here, each its own <section> with an h2 like the account's.
      */}

      {blocked && (
        <p className="mt-4 flex gap-2 rounded-card border border-line bg-surface-2 p-3 text-small text-fg" role="note">
          <ShieldAlert aria-hidden className="mt-0.5 size-5 flex-none text-muted" />
          {t('contrib.me.blocked')}
        </p>
      )}

      <section aria-labelledby="mine-h" className="mt-8" data-testid="my-contributions">
        <h2 id="mine-h" className="text-title font-semibold text-fg">
          {viewer.account ? t('contrib.me.mine') : t('contrib.me.mineDevice')}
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
