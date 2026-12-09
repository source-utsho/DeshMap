import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { FollowingLink } from '@/components/follow/FollowingLink';
import { cn } from '@/components/ui/cn';
import { LanguageSwitch } from '@/components/ui/LanguageSwitch';
import { Mark } from '@/components/ui/Mark';
import { OfflineBanner } from '@/components/ui/OfflineBanner';
import { getT } from '@/lib/i18n/server';

export interface PageFrameProps {
  children: ReactNode;
  /** Shows the "this page is being built" note: for route stubs until their owner fills them. */
  stub?: boolean;
  /** Wider content for pages that need it (the open-data guide, the admin queue). Default 'page' (42rem). */
  width?: 'page' | 'wide';
  className?: string;
}

/**
 * The frame of every page that is not the map (docs/DESIGN.md "Layout": opened directly, a work
 * or place page is a full page). A quiet bar with the mark and the way back to the map, then the
 * page. Server component. When a page is shown inside the map's sheet instead, its owner renders
 * the content without this frame.
 */
export async function PageFrame({ children, stub = false, width = 'page', className }: PageFrameProps) {
  const { t } = await getT();
  return (
    <div className="min-h-dvh bg-bg">
      {/* In the flow here, not over the map: the bar below stays where it is. */}
      <OfflineBanner className="static!" />
      <header className="sticky top-0 z-20 border-b border-line bg-bg/95 pt-[env(safe-area-inset-top,0px)] backdrop-blur supports-[backdrop-filter]:bg-bg/80">
        <div className={cn('mx-auto flex h-14 items-center gap-2 px-4', width === 'wide' ? 'max-w-5xl' : 'max-w-2xl')}>
          <Link href="/" className="pressable tap -ml-2 inline-flex items-center gap-2 rounded-full pr-3 pl-2 text-small font-medium text-fg no-underline hover:bg-surface-2" data-testid="back-to-map">
            <ArrowLeft aria-hidden className="size-5 flex-none" />
            <Mark className="size-7" />
            <span>{t('common.nav.backToMap')}</span>
          </Link>
          <div className="flex-1" />
          <FollowingLink />
          <LanguageSwitch variant="other" />
        </div>
      </header>
      <main id="main" className={cn('mx-auto px-4 pt-5 pb-20', width === 'wide' ? 'max-w-5xl' : 'max-w-2xl', className)}>
        {stub && (
          <aside className="mb-5 rounded-card border border-dashed border-line px-4 py-3" data-testid="stub-note">
            <p className="text-small font-medium text-fg">{t('common.stub.title')}</p>
            <p className="text-small text-muted">{t('common.stub.body')}</p>
          </aside>
        )}
        {children}
      </main>
      <footer className={cn('mx-auto border-t border-line px-4 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]', width === 'wide' ? 'max-w-5xl' : 'max-w-2xl')}>
        {/* The pages nothing else on a page leads to: what DeshMap is, its open data, how to report a mistake. */}
        <nav aria-label={t('common.nav.more')}>
          <ul className="flex flex-wrap gap-x-5 text-small">
            {FOOTER_LINKS.map(({ href, key }) => (
              <li key={href}>
                <Link href={href} className="inline-flex min-h-11 items-center text-muted hover:text-fg" data-testid={`footer-${key}`}>
                  {t(`common.nav.${key}`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </footer>
    </div>
  );
}

const FOOTER_LINKS = [
  { href: '/about', key: 'about' },
  { href: '/data', key: 'data' },
  { href: '/corrections', key: 'corrections' },
] as const;
