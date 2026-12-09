// ROUTE STUB — owner: the search session (dev port 3244). Replace the body; keep the redirect rule.
// TODO(search): ranking, highlighting, more results per kind, the instant overlay sharing this
// logic, empty and error states with suggestions. Works today on the basic search of src/lib/data.

import { Search } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PageFrame } from '@/components/shell/PageFrame';
import { buttonClass } from '@/components/ui/Button';
import { WorkCard } from '@/components/work/WorkCard';
import { search } from '@/lib/data';
import { placeName } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { firmPath, isRecordId, officePath, placePath, workPath } from '@/lib/ids';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t('search.title'), robots: { index: false } };
}

export default async function SearchPage({ searchParams }: Props) {
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? '';
  const { lang, t } = await getT();
  const results = q ? await search(q) : null;
  // Typing a tender number or a record id goes straight to the work (docs/SPEC.md §6).
  if (results?.exact && (isRecordId(q.toUpperCase()) || /^\d+$/.test(results.q))) redirect(workPath(results.exact.recordId));
  const nothing = results && !results.places.length && !results.works.length && !results.firms.length && !results.offices.length;

  return (
    <PageFrame stub>
      <h1 className="text-page font-bold text-fg">{t('search.title')}</h1>
      <form role="search" action="/search" className="mt-3 flex gap-2">
        <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-full border border-line bg-surface px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
          <Search aria-hidden className="size-5 flex-none text-muted" />
          <span className="sr-only">{t('search.label')}</span>
          <input name="q" type="search" defaultValue={q} placeholder={t('search.placeholder')} className="min-w-0 flex-1 bg-transparent text-body text-fg outline-none placeholder:text-muted" />
        </label>
        <button type="submit" className={buttonClass('primary')}>
          {t('search.submit')}
        </button>
      </form>
      {!q && <p className="mt-4 text-small text-muted">{t('search.hint')}</p>}
      {nothing && <p className="mt-6 text-body text-muted">{t('search.none', { q })}</p>}

      {results && results.places.length > 0 && (
        <section aria-labelledby="r-place" className="mt-6">
          <h2 id="r-place" className="text-title font-semibold text-fg">{t('search.group.place')}</h2>
          <ul className="mt-2 flex flex-col">
            {results.places.map((p) => (
              <li key={p.placeId} className="border-b border-line py-2.5">
                <Link href={placePath(p)} className="text-body font-medium">{placeName(p, lang)}</Link>
                {(lang === 'bn' ? p.parentNameBn : p.parentNameEn) && <span className="ml-2 text-small text-muted">{lang === 'bn' ? p.parentNameBn : p.parentNameEn}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {results && results.works.length > 0 && (
        <section aria-labelledby="r-work" className="mt-8">
          <h2 id="r-work" className="text-title font-semibold text-fg">{t('search.group.work')}</h2>
          <ul className="mt-3 flex flex-col gap-3">
            {results.works.map((w) => (
              <li key={w.workId}>
                <WorkCard work={w} lang={lang} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {results && results.firms.length > 0 && (
        <section aria-labelledby="r-firm" className="mt-8">
          <h2 id="r-firm" className="text-title font-semibold text-fg">{t('search.group.firm')}</h2>
          <ul className="mt-2 flex flex-col">
            {results.firms.map((f) => (
              <li key={f.id} className="border-b border-line py-2.5">
                <Link href={firmPath(f.id)} className="text-body font-medium">{f.name}</Link>
                {f.detail && <p className="text-small text-muted">{f.detail}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {results && results.offices.length > 0 && (
        <section aria-labelledby="r-office" className="mt-8">
          <h2 id="r-office" className="text-title font-semibold text-fg">{t('search.group.office')}</h2>
          <ul className="mt-2 flex flex-col">
            {results.offices.map((o) => (
              <li key={o.id} className="border-b border-line py-2.5">
                <Link href={officePath(o.id)} className="text-body font-medium">{o.name}</Link>
                {o.detail && <p className="text-small text-muted">{o.detail}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </PageFrame>
  );
}
