// /data — open data (docs/SPEC.md §12): the bulk file, the API guide, OCDS, how places are found and
// how precise they are, the known limits, and the sources with their licences. Server-rendered;
// the only script is the copy buttons. Words: ./content.ts (both languages).

import { ArrowRight, Braces, Download, ExternalLink, FileCheck2, Info, MapPinned, Scale } from 'lucide-react';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { PageFrame } from '@/components/shell/PageFrame';
import { buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { Skeleton } from '@/components/ui/Skeleton';
import { StageChip } from '@/components/ui/StageChip';
import { StatBlock } from '@/components/ui/StatBlock';
import { getPlaceSummary, pubBuiltAt } from '@/lib/data';
import { formatCount, formatDate, formatNumber, formatTime } from '@/lib/format';
import { STAGE_KEYS, WORK_TYPES, workTypeLabel, type Lang } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { latestBulkFile } from '@/lib/ocds/bulk';
import { worksBody } from '../api/v1/_lib/answers';
import { placeWorks } from '../api/v1/_lib/lists';
import { isoFromPg } from '../api/v1/_lib/query';
import { CodeBlock } from './_components/CodeBlock';
import { PrecisionChart } from './_components/PrecisionChart';
import { Rich } from './_components/Rich';
import { precisionShares } from './_lib/stats';
import { DATA_CONTENT, type DataContent } from './content';

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getT();
  return { title: t('data.page.title'), description: DATA_CONTENT[lang].meta.description };
}

/** The address people reach this site at, for the examples (DESHMAP_ORIGIN in production). */
async function siteOrigin(): Promise<string> {
  if (process.env.DESHMAP_ORIGIN) return new URL(process.env.DESHMAP_ORIGIN).origin;
  const h = await headers();
  const host = h.get('x-forwarded-host')?.split(',')[0].trim() || h.get('host') || 'localhost';
  const proto = h.get('x-forwarded-proto')?.split(',')[0].trim() || 'http';
  return `${proto}://${host}`;
}

/** "571 MB" — decimal units, as download managers print them. */
function fileSize(bytes: number, lang: Lang): string {
  const mb = bytes / 1e6;
  return mb >= 1000 ? `${formatNumber(mb / 1000, lang, { maxDecimals: 1 })} GB` : `${formatNumber(Math.round(mb), lang)} MB`;
}

/** The example list, asked of the API's own code at request time: what is shown is what you get. */
async function liveSample(origin: string): Promise<string> {
  const params = new URLSearchParams({ stage: 'tender_open', limit: '1' });
  const page = await placeWorks('U-166', { stages: ['tender_open'] }, null, 1).catch(() => null);
  if (!page) return '';
  return JSON.stringify(worksBody(page, origin, '/api/v1/places/gazipur-kapasia/works', params), null, 2);
}

const SECTIONS = ['download', 'api', 'ocds', 'locations', 'limits', 'licences'] as const;
type SectionId = (typeof SECTIONS)[number];

const SECTION_ICONS: Record<SectionId, typeof Download> = {
  download: Download,
  api: Braces,
  ocds: FileCheck2,
  locations: MapPinned,
  limits: Info,
  licences: Scale,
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

async function PrecisionSection({ c, lang }: { c: DataContent; lang: Lang }) {
  const shares = await precisionShares();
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

function PrecisionSkeleton() {
  return (
    <div className="rounded-card border border-line bg-surface p-5" aria-hidden>
      <Skeleton className="h-5 w-2/3" />
      <div className="mt-5 flex flex-col gap-5">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    </div>
  );
}

export default async function DataPage() {
  const { lang, t } = await getT();
  const c = DATA_CONTENT[lang];
  const origin = await siteOrigin();
  const [bulk, builtAtText, national, listResponse] = await Promise.all([latestBulkFile(), pubBuiltAt(), getPlaceSummary('BD'), liveSample(origin)]);
  const builtAt = isoFromPg(builtAtText);
  const base = `${origin}/api/v1`;
  const copy = { label: c.api.copy, doneLabel: c.api.copied };

  const listExample = `curl "${base}/places/gazipur-kapasia/works?stage=tender_open&limit=1"`;
  const workExample = `curl "${base}/works/T-1082903"`;
  const loopExample = `let url = "${base}/works?place=gazipur-kapasia&stage=tender_open";
while (url) {
  const page = await (await fetch(url)).json();
  for (const work of page.items) console.log(work.id, work.headline.en);
  url = page.next;
}`;

  return (
    <PageFrame width="wide">
      <div data-testid="data-page">
        <header className="max-w-3xl">
          <h1 className="text-page font-bold text-fg">{t('data.page.title')}</h1>
          <p className="mt-3 text-body text-muted">{c.lead}</p>
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
            <div>
              <StatBlock label={c.facts.works} value={formatCount(national?.nWorks ?? null, lang)} />
            </div>
            <div>
              <StatBlock label={c.facts.built} value={<span className="text-body">{builtAt ? formatDate(builtAt, lang) : '—'}</span>} note={builtAt ? formatTime(builtAt, lang) : undefined} />
            </div>
            <div>
              <StatBlock label={c.facts.licence} value={<span lang="en">{c.facts.licenceValue}</span>} />
            </div>
          </dl>
        </header>

        <div className="mt-6">
          <Nav c={c} variant="chips" />
        </div>

        <div className="mt-8 lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-12">
          <aside className="hidden lg:block">
            <Nav c={c} variant="aside" />
          </aside>

          <div className="flex min-w-0 max-w-3xl flex-col gap-10">
            {/* ───────── the bulk file ───────── */}
            <Section id="download" title={c.download.title}>
              <p>{c.download.body}</p>
              {bulk ? (
                <div className="rounded-card border border-line bg-surface p-4 sm:p-5" data-testid="bulk-file">
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-small">
                    <div>
                      <dt className="text-caption text-muted">{c.download.size}</dt>
                      <dd className="num font-semibold text-fg">{fileSize(bulk.file.bytes, lang)}</dd>
                    </div>
                    <div>
                      <dt className="text-caption text-muted">{c.download.releases}</dt>
                      <dd className="num font-semibold text-fg">{formatCount(bulk.file.releases, lang)}</dd>
                    </div>
                    <div>
                      <dt className="text-caption text-muted">{c.download.dataFrom}</dt>
                      <dd className="font-semibold text-fg">{formatDate(bulk.file.dataBuiltAt, lang)}</dd>
                    </div>
                    <div>
                      <dt className="text-caption text-muted">{c.download.format}</dt>
                      <dd className="font-semibold text-fg">{c.download.formatValue}</dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-caption text-muted">{c.download.checksum}</dt>
                      <dd lang="en" className="font-mono text-caption break-all text-fg" data-testid="bulk-sha256">
                        {bulk.file.sha256}
                      </dd>
                    </div>
                  </dl>
                  <a href="/data/download" download className={buttonClass('primary', 'mt-5 w-full sm:w-auto')} data-testid="bulk-download">
                    <Download aria-hidden className="size-5" />
                    {c.download.button(fileSize(bulk.file.bytes, lang))}
                  </a>
                  <p className="mt-3 text-small text-muted">{c.download.note}</p>
                </div>
              ) : (
                <p className="rounded-card border border-dashed border-line px-4 py-3 text-small text-muted" data-testid="bulk-missing">
                  {c.download.missing}
                </p>
              )}
              <p className="text-small text-muted">
                <Rich text={c.download.headers} />
              </p>
              <p className="text-small text-muted">{c.download.notIncluded}</p>
            </Section>

            {/* ───────── the API ───────── */}
            <Section id="api" title={c.api.title}>
              <p>{c.api.intro}</p>
              <CodeBlock caption={c.api.base} code={base} copy={copy} wrap />

              <SubHeading>{c.api.rulesTitle}</SubHeading>
              <dl className="flex flex-col divide-y divide-line rounded-card border border-line bg-surface">
                {c.api.rules.map((rule) => (
                  <div key={rule.title} className="px-4 py-3">
                    <dt className="text-small font-semibold text-fg">{rule.title}</dt>
                    <dd className="mt-0.5 text-small text-muted">
                      <Rich text={rule.body} />
                    </dd>
                  </div>
                ))}
              </dl>

              <SubHeading>{c.api.endpointsTitle}</SubHeading>
              <ul className="flex flex-col divide-y divide-line rounded-card border border-line bg-surface" data-testid="endpoints">
                {c.api.endpoints.map((e) => (
                  <li key={e.path} className="px-4 py-3">
                    <p lang="en" className="font-mono text-small break-all text-fg">
                      <span className="mr-2 rounded bg-accent-soft px-1.5 py-0.5 text-caption font-semibold text-accent">GET</span>
                      {e.path}
                    </p>
                    <p className="mt-1 text-small text-muted">
                      <Rich text={e.what} />
                    </p>
                  </li>
                ))}
              </ul>

              <SubHeading>{c.api.filtersTitle}</SubHeading>
              <dl className="flex flex-col gap-4">
                {c.api.filters.map((f, i) => (
                  <div key={f.title}>
                    <dt className="text-small font-semibold text-fg">
                      <Rich text={f.title} />
                    </dt>
                    <dd className="mt-1 text-small text-muted">
                      <Rich text={f.body} />
                      {i === 0 && (
                        <ul className="mt-2 flex flex-wrap gap-2" aria-label={c.api.stagesLabel}>
                          {STAGE_KEYS.map((s) => (
                            <li key={s} className="inline-flex max-w-full flex-wrap items-center gap-1.5">
                              <code lang="en" className="font-mono text-caption text-fg">
                                {s}
                              </code>
                              <StageChip stage={s} lang={lang} size="sm" />
                            </li>
                          ))}
                        </ul>
                      )}
                      {i === 1 && (
                        <ul className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2" aria-label={c.api.typesLabel}>
                          {WORK_TYPES.map((w) => (
                            <li key={w} className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                              <code lang="en" className="font-mono text-caption text-fg">
                                {w}
                              </code>
                              <span className="text-caption text-muted">{workTypeLabel(w, lang)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>

              <SubHeading>{c.api.examplesTitle}</SubHeading>
              <CodeBlock caption={c.api.exampleList} label="curl" code={listExample} copy={copy} wrap />
              {listResponse && <CodeBlock folded={c.api.exampleResponse} label="JSON" code={listResponse} />}
              <CodeBlock caption={c.api.exampleWork} label="curl" code={workExample} copy={copy} wrap />
              <CodeBlock caption={c.api.exampleLoop} label="JavaScript" code={loopExample} copy={copy} />
            </Section>

            {/* ───────── OCDS ───────── */}
            <Section id="ocds" title={c.ocds.title}>
              <p>{c.ocds.intro}</p>
              <SubHeading>{c.ocds.mappingTitle}</SubHeading>
              <dl className="flex flex-col divide-y divide-line rounded-card border border-line bg-surface" data-testid="ocds-mapping">
                {c.ocds.mapping.map((m) => (
                  <div key={m.ours} className="grid grid-cols-1 gap-1 px-4 py-3 md:grid-cols-[12rem_minmax(0,1fr)] md:gap-4">
                    <dt className="text-small font-semibold text-fg">{m.ours}</dt>
                    <dd className="text-small text-muted">
                      <Rich text={m.theirs} />
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="rounded-card border border-line bg-accent-soft/50 px-4 py-3 text-small text-fg" data-testid="ocid-note">
                <Rich text={c.ocds.ocid} />
              </p>
              <p className="text-small text-muted">{c.ocds.releases}</p>
              <p className="text-small text-muted">{c.ocds.notIncluded}</p>
              <p className="text-small text-muted">{c.ocds.checked}</p>
              <p className="text-small text-muted">
                <Rich text={c.ocds.endpoints} />
              </p>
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
              <Suspense fallback={<PrecisionSkeleton />}>
                <PrecisionSection c={c} lang={lang} />
              </Suspense>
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
              <dl className="flex flex-col divide-y divide-line rounded-card border border-line bg-surface">
                {c.limits.items.map((item) => (
                  <div key={item.title} className="px-4 py-3.5">
                    <dt className="text-small font-semibold text-fg">{item.title}</dt>
                    <dd className="mt-1 text-small text-muted">{item.body}</dd>
                  </div>
                ))}
              </dl>
            </Section>

            {/* ───────── sources and licences ───────── */}
            <Section id="licences" title={c.licences.title}>
              <p>{c.licences.ours}</p>
              <div className="rounded-card border border-line bg-surface-2 px-4 py-3">
                <p className="text-caption text-muted">{c.licences.credit}</p>
                <p className="mt-0.5 text-small text-fg" data-testid="credit-line">
                  {c.licences.creditLine}
                </p>
              </div>
              <SubHeading>{c.licences.sourcesTitle}</SubHeading>
              <ul className="flex flex-col divide-y divide-line rounded-card border border-line bg-surface" data-testid="sources">
                {c.licences.sources.map((s) => (
                  <li key={s.name} className="px-4 py-3">
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-start gap-1.5 text-small font-semibold">
                      <span>{s.name}</span>
                      <ExternalLink aria-hidden className="mt-1 size-3.5 flex-none" />
                    </a>
                    <p className="mt-1 text-small text-muted">
                      <span className="sr-only">{c.licences.what}: </span>
                      {s.what}
                    </p>
                    <p className="mt-1.5">
                      <span className="sr-only">{c.licences.terms}: </span>
                      <span className="inline-block rounded-lg border border-line bg-surface-2 px-2.5 py-0.5 text-caption text-fg">{s.terms}</span>
                    </p>
                  </li>
                ))}
              </ul>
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
