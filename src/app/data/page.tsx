// /data — where the information comes from (docs/SPEC.md §12): the sources with the credit each asks
// for, how often each is refreshed, how places are found and how precise they are, and the known
// limits. No download and no API (card ND1, owner 24 Dec 2026). Server-rendered, no script.
// Words: ./content.ts (both languages).

import { ArrowRight, Database, ExternalLink, Info, MapPinned, RefreshCw, Scale } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { PageFrame } from '@/components/shell/PageFrame';
import { cn } from '@/components/ui/cn';
import { StatBlock } from '@/components/ui/StatBlock';
import { pubBuiltAt } from '@/lib/data';
import { formatCount, formatDate, formatTime } from '@/lib/format';
import type { Lang } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { PrecisionChart } from './_components/PrecisionChart';
import { precisionShares, type PrecisionShares } from './_lib/stats';
import { DATA_CONTENT, type DataContent } from './content';

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getT();
  return { title: t('data.page.title'), description: DATA_CONTENT[lang].meta.description };
}

/** Postgres's `timestamptz::text` ("2026-12-24 07:10:00+06") as an ISO time, or null. */
function isoFromPg(text: string): string | null {
  const t = Date.parse(text.trim().replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'));
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

const SECTIONS = ['sources', 'refresh', 'locations', 'limits', 'reuse'] as const;
type SectionId = (typeof SECTIONS)[number];

const SECTION_ICONS: Record<SectionId, typeof Database> = {
  sources: Database,
  refresh: RefreshCw,
  locations: MapPinned,
  limits: Info,
  reuse: Scale,
};

function Section({ id, title, children, className }: { id: SectionId; title: string; children: ReactNode; className?: string }) {
  const Icon = SECTION_ICONS[id];
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={cn('scroll-mt-20 border-t border-line pt-8', className)} data-section={id}>
      <h2 id={`${id}-h`} className="flex items-start gap-3 text-title font-semibold text-fg">
        <span className="mt-0.5 inline-flex size-8 flex-none items-center justify-center rounded-full bg-accent-soft text-accent">
          <Icon aria-hidden className="size-4.5" />
        </span>
        <span className="min-w-0">{title}</span>
      </h2>
      <div className="mt-4 flex flex-col gap-4 text-body text-fg">{children}</div>
    </section>
  );
}

function SubHeading({ children }: { children: ReactNode }) {
  return <h3 className="mt-2 text-body font-semibold text-fg">{children}</h3>;
}

function Nav({ c, variant }: { c: DataContent; variant: 'chips' | 'aside' }) {
  const items = SECTIONS.map((id) => ({ id, label: c.nav[id] }));
  if (variant === 'chips') {
    return (
      <nav aria-label={c.nav.label} className="lg:hidden" data-testid="data-nav">
        <ul className="flex flex-wrap gap-2">
          {items.map((item) => (
            <li key={item.id}>
              <a href={`#${item.id}`} className="pressable inline-flex h-11 items-center rounded-full border border-line bg-surface px-4 text-small text-fg no-underline hover:bg-surface-2">
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    );
  }
  return (
    <nav aria-label={c.nav.label} className="sticky top-20 hidden lg:block">
      <p className="text-caption font-medium text-muted">{c.nav.label}</p>
      <ul className="mt-2 flex flex-col border-l border-line">
        {items.map((item) => (
          <li key={item.id}>
            <a href={`#${item.id}`} className="-ml-px block border-l-2 border-transparent py-1.5 pl-3 text-small text-muted no-underline hover:border-accent hover:text-fg">
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function PrecisionSection({ c, lang, shares }: { c: DataContent; lang: Lang; shares: PrecisionShares }) {
  return (
    <PrecisionChart
      lang={lang}
      title={c.locations.chartTitle}
      note={c.locations.chartNote(formatCount(shares.total, lang))}
      total={shares.total}
      countLabel={c.locations.share}
      rows={shares.rows.map((r) => ({ ...r, explain: c.locations.precision[r.precision] }))}
    />
  );
}

function ItemList({ items }: { items: DataContent['refresh']['items'] }) {
  return (
    <dl className="flex flex-col divide-y divide-line rounded-card border border-line bg-surface">
      {items.map((item) => (
        <div key={item.title} className="px-4 py-3.5">
          <dt className="text-small font-semibold text-fg">{item.title}</dt>
          <dd className="mt-1 text-small text-muted">{item.body}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function DataPage() {
  const { lang, t } = await getT();
  const c = DATA_CONTENT[lang];
  // The works counted once (src/app/data/_lib/stats.ts, kept until the next rebuild): the total and the chart agree.
  const [builtAtText, shares] = await Promise.all([pubBuiltAt(), precisionShares()]);
  const builtAt = isoFromPg(builtAtText);

  return (
    <PageFrame width="wide">
      <div data-testid="data-page">
        <header className="max-w-3xl">
          <h1 className="text-page font-bold text-fg">{t('data.page.title')}</h1>
          <p className="mt-3 text-body text-muted">{c.lead}</p>
          <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
            <div>
              <StatBlock label={c.facts.works} value={formatCount(shares.total, lang)} />
            </div>
            <div>
              <StatBlock label={c.facts.built} value={<span className="text-body">{builtAt ? formatDate(builtAt, lang) : '—'}</span>} note={builtAt ? formatTime(builtAt, lang) : undefined} />
            </div>
            <div>
              <StatBlock label={c.facts.sources} value={formatCount(c.sources.list.length, lang)} />
            </div>
          </div>
        </header>

        <div className="mt-6">
          <Nav c={c} variant="chips" />
        </div>

        <div className="mt-8 lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-12">
          <aside className="hidden lg:block">
            <Nav c={c} variant="aside" />
          </aside>

          <div className="flex min-w-0 max-w-3xl flex-col gap-10">
            {/* ───────── the sources, with the credit each asks for ───────── */}
            <Section id="sources" title={c.sources.title}>
              <p>{c.sources.intro}</p>
              <ul className="flex flex-col divide-y divide-line rounded-card border border-line bg-surface" data-testid="sources">
                {c.sources.list.map((s) => (
                  <li key={s.name} className="px-4 py-3">
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-start gap-1.5 text-small font-semibold">
                      <span>{s.name}</span>
                      <ExternalLink aria-hidden className="mt-1 size-3.5 flex-none" />
                    </a>
                    <p className="mt-1 text-small text-muted">
                      <span className="sr-only">{c.sources.what}: </span>
                      {s.what}
                    </p>
                    <p className="mt-1.5">
                      <span className="sr-only">{c.sources.terms}: </span>
                      <span className="inline-block rounded-lg border border-line bg-surface-2 px-2.5 py-0.5 text-caption text-fg">{s.terms}</span>
                    </p>
                  </li>
                ))}
              </ul>
              <p className="text-small text-muted" data-testid="odbl-notice">
                {c.sources.odbl}
              </p>
            </Section>

            {/* ───────── how often ───────── */}
            <Section id="refresh" title={c.refresh.title}>
              <p>{c.refresh.intro}</p>
              <ItemList items={c.refresh.items} />
            </Section>

            {/* ───────── locations ───────── */}
            <Section id="locations" title={c.locations.title}>
              <p>{c.locations.officeDistrict}</p>
              <SubHeading>{c.locations.findsTitle}</SubHeading>
              <ul className="flex list-disc flex-col gap-1.5 pl-5 text-small text-fg marker:text-muted">
                {c.locations.finds.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              <p className="text-small text-muted">{c.locations.badgesIntro}</p>
              <PrecisionSection c={c} lang={lang} shares={shares} />
              <SubHeading>{c.locations.notDrawnTitle}</SubHeading>
              <ul className="flex list-disc flex-col gap-1.5 pl-5 text-small text-fg marker:text-muted">
                {c.locations.notDrawn.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              <p className="text-small text-muted">{c.locations.accuracy}</p>
            </Section>

            {/* ───────── limits ───────── */}
            <Section id="limits" title={c.limits.title}>
              <p>{c.limits.intro}</p>
              <ItemList items={c.limits.items} />
            </Section>

            {/* ───────── using it: no reuse of the compilation, the sources stay linked ───────── */}
            <Section id="reuse" title={c.reuse.title}>
              {c.reuse.body.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </Section>

            {/* ───────── where next ───────── */}
            <nav className="grid grid-cols-1 gap-3 border-t border-line pt-8 sm:grid-cols-2" aria-label={c.more.about}>
              {[
                { href: '/corrections', title: c.more.corrections, body: c.more.correctionsBody },
                { href: '/about', title: c.more.about, body: c.more.aboutBody },
              ].map((link) => (
                <Link key={link.href} href={link.href} className="pressable group flex items-center gap-3 rounded-card border border-line bg-surface p-4 no-underline hover:bg-surface-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-body font-semibold text-fg">{link.title}</span>
                    <span className="block text-small text-muted">{link.body}</span>
                  </span>
                  <ArrowRight aria-hidden className="size-5 flex-none text-accent" />
                </Link>
              ))}
            </nav>
          </div>
        </div>
      </div>
    </PageFrame>
  );
}
