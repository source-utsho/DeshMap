'use client';

// "Do you know which work this is?" on an approved open report (src/lib/contrib/answer.ts): the
// person picks one work, from the works on the report's road, the works of its area, or a search,
// and sends it. Only which work goes (and which report); it waits for a moderator like every
// contribution. Closed until tapped, so the report's photos stay the first thing on a phone.

import { Check, MapPin, MessageSquareReply, Route, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { StageChip } from '@/components/ui/StageChip';
import { toAnswerChoice, type AnswerChoice } from '@/lib/contrib/answer';
import { call } from '@/lib/contrib/client';
import type { WorkCardData } from '@/lib/data/types';
import { formatMonthYear } from '@/lib/format';

function errorKey(code: string) {
  switch (code) {
    case 'offline':
      return 'contrib.error.offline' as const;
    case 'rate_limited':
      return 'contrib.error.rate_limited' as const;
    case 'blocked':
      return 'contrib.page.blocked' as const;
    case 'too_many_pending':
      return 'contrib.error.too_many_pending' as const;
    case 'no_such_work':
      return 'contrib.error.no_such_work' as const;
    case 'no_such_report':
      return 'contrib.error.no_such_report' as const;
    case 'report_answered':
      return 'contrib.error.report_answered' as const;
    case 'closed':
      return 'contrib.error.closed' as const;
    default:
      return 'contrib.error.generic' as const;
  }
}

export interface AnswerChooserProps {
  openReportId: string;
  /** Works on the report's road, with the road's name (null: no name, or no road). */
  road: { name: string | null; works: AnswerChoice[] } | null;
  /** Works of the report's area, with the area's name. */
  area: { name: string; works: AnswerChoice[] };
}

export function AnswerChooser({ openReportId, road, area }: AnswerChooserProps) {
  const { lang, t } = useI18n();
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<AnswerChoice | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<AnswerChoice[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const headline = (c: AnswerChoice) => (lang === 'bn' ? (c.headlineBn ?? c.headlineEn) : (c.headlineEn ?? c.headlineBn)) ?? c.title ?? c.recordId;

  const search = async () => {
    const q = query.trim();
    if (!q) return;
    setSearching(true);
    const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { credentials: 'same-origin', headers: { accept: 'application/json' } }).catch(() => null);
    const data = r?.ok ? ((await r.json().catch(() => null)) as { works?: WorkCardData[] } | null) : null;
    setResults((data?.works ?? []).map(toAnswerChoice));
    setSearching(false);
  };

  const send = async () => {
    if (!chosen) return;
    setBusy(true);
    setError(null);
    const result = await call('/api/contrib', { body: { kind: 'answer', openReportId, recordId: chosen.recordId } });
    setBusy(false);
    if (!result.ok) return setError(t(errorKey(result.code)));
    setSent(true);
    router.refresh();
  };

  if (sent) {
    return (
      <p className="flex items-start gap-2 rounded-card border border-line bg-surface-2 p-3 text-small text-fg" role="status" data-testid="answer-sent">
        <Check aria-hidden className="mt-0.5 size-4 flex-none text-accent" />
        {t('contrib.answer.sent')}
      </p>
    );
  }

  if (!open) {
    return (
      <Button variant="outline" className="w-full" onClick={() => setOpen(true)} icon={<MessageSquareReply aria-hidden className="size-5" />} data-testid="answer-open">
        {t('contrib.answer.ask')}
      </Button>
    );
  }

  const choiceList = (works: AnswerChoice[], testid: string) => (
    <ul className="mt-1 flex flex-col gap-1.5" data-testid={testid}>
      {works.map((w) => (
        <li key={w.recordId}>
          <button
            type="button"
            onClick={() => setChosen(w)}
            className="pressable flex min-h-11 w-full flex-col items-start gap-1 rounded-2xl border border-line bg-surface px-3 py-2 text-left text-small text-fg"
            data-testid="answer-choice"
            data-rid={w.recordId}
          >
            <span className="clamp-2">{headline(w)}</span>
            {/* Titles read alike ("Road work in … Upazila"): the stage and its month tell them apart. */}
            <span className="flex flex-wrap items-center gap-x-2 text-caption text-muted">
              <StageChip stage={w.stage} lang={lang} size="sm" />
              {w.date && <span>{formatMonthYear(w.date, lang)}</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="rounded-card border border-line bg-surface p-4" data-testid="answer-chooser">
      <h3 className="text-body font-semibold text-fg">{t('contrib.answer.ask')}</h3>
      <p className="mt-1 text-small text-muted">{t('contrib.answer.choose')}</p>

      {chosen ? (
        <div className="mt-3" data-testid="answer-chosen" data-rid={chosen.recordId}>
          <p className="text-caption font-medium text-muted">{t('contrib.answer.chosen')}</p>
          <p className="mt-0.5 text-body font-semibold text-fg">{headline(chosen)}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-caption text-muted">
            <StageChip stage={chosen.stage} lang={lang} size="sm" />
            {chosen.date && <span>{formatMonthYear(chosen.date, lang)}</span>}
          </p>
          <div className="mt-3 flex flex-col gap-2">
            <Button onClick={() => void send()} busy={busy} data-testid="answer-send">
              {t('contrib.answer.send')}
            </Button>
            <Button variant="ghost" onClick={() => setChosen(null)} disabled={busy} data-testid="answer-change">
              {t('contrib.answer.change')}
            </Button>
          </div>
          <p className="mt-2 text-caption text-muted">{t('contrib.answer.sendNote')}</p>
          {error && (
            <p className="mt-2 text-small font-medium text-st-overdue" role="alert" data-testid="answer-error">
              {error}
            </p>
          )}
        </div>
      ) : (
        <>
          {road && road.works.length > 0 && (
            <div className="mt-3">
              <p className="flex items-center gap-1.5 text-caption font-medium text-muted">
                <Route aria-hidden className="size-4 flex-none" />
                {road.name ? (
                  <span>
                    {t('contrib.answer.onRoad')} <span lang="en">{road.name}</span>
                  </span>
                ) : (
                  t('contrib.answer.onThisRoad')
                )}
              </p>
              {choiceList(road.works, 'answer-road')}
            </div>
          )}
          {area.works.length > 0 && (
            <div className="mt-3">
              <p className="flex items-center gap-1.5 text-caption font-medium text-muted">
                <MapPin aria-hidden className="size-4 flex-none" />
                {t('contrib.answer.inArea', { place: area.name })}
              </p>
              {choiceList(area.works, 'answer-area')}
            </div>
          )}
          {!(road && road.works.length) && !area.works.length && <p className="mt-3 text-small text-muted">{t('contrib.answer.noChoices')}</p>}

          <form
            className="mt-4 flex gap-2"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              void search();
            }}
          >
            <label className="sr-only" htmlFor={`${id}-q`}>
              {t('contrib.answer.search')}
            </label>
            <input
              id={`${id}-q`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('contrib.answer.search')}
              title={t('contrib.answer.searchHint')}
              className="min-h-11 min-w-0 flex-1 rounded-full border border-line bg-surface px-4 text-body text-fg"
              data-testid="answer-search"
            />
            <button type="submit" aria-label={t('contrib.answer.searchButton')} className="pressable flex size-11 flex-none items-center justify-center rounded-full border border-line bg-surface text-fg" disabled={searching}>
              <Search aria-hidden className="size-5" />
            </button>
          </form>
          {searching && <p className="mt-2 text-small text-muted">{t('contrib.answer.searching')}</p>}
          {!searching && results && (results.length ? choiceList(results, 'answer-results') : <p className="mt-2 text-small text-muted">{t('contrib.answer.noResults')}</p>)}
        </>
      )}
    </div>
  );
}
