import { Ban, Inbox, MapPinCheck, MessageSquareText, ScrollText, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ClientMessages } from '@/components/providers/ClientMessages';
import { PageFrame } from '@/components/shell/PageFrame';
import { cn } from '@/components/ui/cn';
import type { Admin } from '@/lib/auth/admin';
import { formatNumber } from '@/lib/format';
import { getT } from '@/lib/i18n/server';
import { AdminSignIn } from './AdminSignIn';
import { AdminSignOut } from './AdminSignOut';

export type AdminSection = 'queue' | 'published' | 'corrections' | 'sites' | 'log' | 'blocked';

const SECTIONS = [
  { key: 'queue', href: '/admin', icon: Inbox },
  { key: 'published', href: '/admin/published', icon: ShieldCheck },
  { key: 'corrections', href: '/admin/corrections', icon: MessageSquareText },
  { key: 'sites', href: '/admin/sites', icon: MapPinCheck },
  { key: 'log', href: '/admin/log', icon: ScrollText },
  { key: 'blocked', href: '/admin/blocked', icon: Ban },
] as const;

/** The sign-in screen of the console: nothing else of it is rendered, or loaded, without a session. */
export async function AdminSignInPage() {
  const { t } = await getT();
  return (
    <PageFrame>
      <div className="mx-auto max-w-sm pt-6">
        <span className="flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent">
          <ShieldCheck aria-hidden className="size-6" />
        </span>
        <h1 className="mt-4 text-page font-bold text-fg">{t('admin.page.title')}</h1>
        <h2 className="mt-1 text-title font-semibold text-fg">{t('admin.signin.title')}</h2>
        <p className="mt-1 text-small text-muted">{t('admin.signin.note')}</p>
        <ClientMessages namespaces={['admin']}>
          <AdminSignIn className="mt-6" />
        </ClientMessages>
      </div>
    </PageFrame>
  );
}

/** The console's frame: who is signed in, the four sections, sign out. */
export async function AdminFrame({ admin, active, queueCount, correctionsCount, children }: { admin: Admin; active: AdminSection; queueCount?: number; correctionsCount?: number; children: ReactNode }) {
  const { lang, t } = await getT();
  return (
    <PageFrame width="wide">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-page font-bold text-fg">{t('admin.page.title')}</h1>
          <p className="text-small text-muted" data-testid="admin-who">
            {t('admin.signedInAs', { name: admin.label })}
          </p>
        </div>
        <ClientMessages namespaces={['admin']}>
          <AdminSignOut />
        </ClientMessages>
      </div>
      <nav aria-label={t('admin.nav.label')} className="-mx-4 mt-4 overflow-x-auto px-4">
        <ul className="flex min-w-max gap-1 border-b border-line">
          {SECTIONS.map(({ key, href, icon: Icon }) => (
            <li key={key}>
              <Link
                href={href}
                aria-current={active === key ? 'page' : undefined}
                className={cn(
                  '-mb-px flex h-12 items-center gap-2 border-b-2 px-3 text-small font-medium no-underline',
                  active === key ? 'border-accent text-fg' : 'border-transparent text-muted hover:text-fg',
                )}
              >
                <Icon aria-hidden className="size-4" />
                {t(`admin.nav.${key}`)}
                {key === 'queue' && queueCount !== undefined && queueCount > 0 && (
                  <span className="rounded-full bg-accent px-2 text-caption font-semibold text-on-accent num" data-testid="queue-count">
                    {formatNumber(queueCount, lang)}
                  </span>
                )}
                {key === 'corrections' && correctionsCount !== undefined && correctionsCount > 0 && (
                  <span className="rounded-full bg-accent px-2 text-caption font-semibold text-on-accent num" data-testid="corrections-count">
                    {formatNumber(correctionsCount, lang)}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mt-6">{children}</div>
    </PageFrame>
  );
}
