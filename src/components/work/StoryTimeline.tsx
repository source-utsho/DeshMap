// The story timeline of a work (docs/SPEC.md §3, docs/DESIGN.md "Timeline"): one node per step in
// the stage colour; a step the source did not publish stays in the list, hollow and labelled, so a
// gap reads as a gap. The rules are in ./story.ts; this file only puts them into words.
// Server component.

import { HardHat } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import { DateText } from '@/components/ui/DateText';
import { STAGE_ICONS } from '@/components/ui/icons';
import { stageVar } from '@/lib/design/tokens';
import { formatCount, formatDate, formatFiscalYear, formatPercent, formatTaka } from '@/lib/format';
import { recordKindLabel, type Lang, type RecordKind, type Translator } from '@/lib/i18n';
import { methodKey } from './fields';
import type { StoryStep } from './story';

export interface StoryTimelineProps {
  steps: StoryStep[];
  lang: Lang;
  t: Translator;
  /** record id → kind, to name a step's source ("Contract C-520801"). */
  kinds: Record<string, RecordKind>;
  className?: string;
}

/** Below half a percent either way a difference is "about the same". */
const SAME = 0.005;

function Line({ children, tone = 'fg' }: { children: ReactNode; tone?: 'fg' | 'muted' }) {
  return <li className={cn(tone === 'muted' ? 'text-muted' : 'text-fg')}>{children}</li>;
}

function plannedNote(t: Translator, lang: Lang, actual: string | null, planned: string | null): ReactNode {
  if (!planned || !actual || planned.slice(0, 10) === actual.slice(0, 10)) return null;
  return <span className="text-muted"> · {t('work.story.planned', { date: formatDate(planned, lang) })}</span>;
}

function stepTitle(step: StoryStep, t: Translator): string {
  if (step.key === 'plan') {
    if (step.source === 'local') return t('work.story.step.plan.local');
    if (step.source === 'project') return t('work.story.step.plan.project');
    if (step.source === 'approval') return t('work.story.step.plan.approval');
    if (step.source === 'order') return t('work.story.step.plan.order');
    if (step.source === 'listed') return t('work.story.step.plan.listed');
  }
  return t(`work.story.step.${step.key}`);
}

function facts(step: StoryStep, lang: Lang, t: Translator): ReactNode[] {
  const out: ReactNode[] = [];
  const d = (date: string) => formatDate(date, lang);
  switch (step.key) {
    case 'plan': {
      if (step.state === 'missing') {
        out.push(<Line tone="muted">{t('work.story.plan.missing')}</Line>);
        break;
      }
      if (step.fiscalYear) {
        out.push(<Line tone="muted">{step.source === 'egp' ? t('work.story.plan.fiscalYear', { year: formatFiscalYear(step.fiscalYear, lang) }) : t('work.story.plan.fiscalYearOther', { year: formatFiscalYear(step.fiscalYear, lang) })}</Line>);
      }
      if (step.amountTaka) {
        const amount = formatTaka(step.amountTaka, lang);
        out.push(<Line>{t(step.amountKind === 'estimate' ? 'work.story.plan.estimate' : step.amountKind === 'approved' ? 'work.story.plan.approved' : 'work.story.plan.allocation', { amount })}</Line>);
      }
      if (step.totalCostTaka) out.push(<Line>{t('work.story.plan.totalCost', { amount: formatTaka(step.totalCostTaka, lang) })}</Line>);
      if (step.plannedTender) out.push(<Line>{t('work.story.plan.tender', { date: d(step.plannedTender) })}</Line>);
      if (step.plannedSigning) out.push(<Line>{t('work.story.plan.signing', { date: d(step.plannedSigning) })}</Line>);
      if (step.source !== 'egp' && step.plannedStart && step.plannedCompletion) {
        out.push(<Line>{t('work.story.plan.period', { start: d(step.plannedStart), end: d(step.plannedCompletion) })}</Line>);
      } else if (step.plannedCompletion) {
        out.push(<Line>{t('work.story.plan.completion', { date: d(step.plannedCompletion) })}</Line>);
      }
      break;
    }
    case 'tender': {
      if (step.state === 'not_yet' && step.stale) {
        // Planned two fiscal years ago or more and never tendered: not "not yet" (review round 1).
        if (step.plannedPublish) out.push(<Line tone="muted">{t('work.story.plan.tender', { date: d(step.plannedPublish) })}</Line>);
        out.push(<Line>{t('work.story.tender.stale')}</Line>);
        break;
      }
      if (step.state === 'not_yet') {
        out.push(<Line tone="muted">{step.plannedPublish ? t('work.story.plan.tender', { date: d(step.plannedPublish) }) : t('work.story.tender.notYet')}</Line>);
        break;
      }
      if (step.state !== 'done') break;
      if (step.publishedAt) {
        out.push(
          <Line>
            {step.noticeCaptured ? t('work.story.tender.published', { date: d(step.publishedAt) }) : t('work.story.tender.advertised', { date: d(step.publishedAt) })}
            {plannedNote(t, lang, step.publishedAt, step.plannedPublish)}
          </Line>,
        );
      }
      if (step.closesAt) {
        out.push(
          step.open ? (
            <Line>
              {t('work.story.tender.closes', { date: '' }).trim()} <DateText date={step.closesAt} lang={lang} className="font-medium" />
            </Line>
          ) : step.cancelled && step.closesAt > new Date().toISOString() ? (
            // Cancelled before its closing day: it never closed.
            <Line>{t('work.story.tender.wasToClose', { date: d(step.closesAt) })}</Line>
          ) : (
            <Line>{t('work.story.tender.closed', { date: d(step.closesAt) })}</Line>
          ),
        );
      }
      if (step.noticeStart && step.noticeCompletion) {
        out.push(<Line>{t('work.story.tender.period', { start: d(step.noticeStart), end: d(step.noticeCompletion) })}</Line>);
      } else if (step.noticeCompletion) {
        out.push(<Line>{t('work.story.tender.completion', { date: d(step.noticeCompletion) })}</Line>);
      }
      const method = step.method ? methodKey(step.method) : null;
      if (method) out.push(<Line>{`${t(`work.method.${method}`)} — ${t(`work.method.${method}.hint`)}`}</Line>);
      else if (step.method) out.push(<Line>{step.method}</Line>);
      if (step.bidsReceived !== null) {
        out.push(
          <Line>
            {step.bidsResponsive !== null && step.bidsResponsive !== step.bidsReceived
              ? t('work.story.tender.bidsResponsive', { n: step.bidsReceived, ok: step.bidsResponsive })
              : t('work.story.tender.bids', { n: step.bidsReceived })}
            {step.documentsSold !== null && step.documentsSold !== step.bidsReceived && <span className="text-muted"> · {t('work.story.tender.documentsSold', { n: step.documentsSold })}</span>}
          </Line>,
        );
      } else if (!step.open && !step.cancelled) {
        out.push(<Line tone="muted">{t('work.story.tender.bidsUnknown')}</Line>);
      }
      if (step.cancelledBefore > 0) out.push(<Line tone="muted">{t('work.story.tender.retendered', { n: step.cancelledBefore })}</Line>);
      if (step.cancelled) out.push(<Line>{t('work.story.tender.cancelled')}</Line>);
      // (round 2, R1: from an award published outside e-GP there is no award page)
      if (!step.noticeCaptured)
        out.push(<Line tone="muted">{t(step.recordId && !step.recordId.startsWith('C-') ? 'work.story.tender.noNoticeOutside' : 'work.story.tender.noNotice')}</Line>);
      break;
    }
    case 'award': {
      if (step.state !== 'done') break;
      if (step.firm) {
        out.push(
          <Line>
            <span className="inline-flex items-start gap-1.5">
              <HardHat aria-hidden className="mt-[0.1875rem] size-4 flex-none text-muted" />
              {/* Linked once, at the top of the page: one tab stop per destination. */}
              <span className="font-medium break-words">{step.firm.name}</span>
            </span>
          </Line>,
        );
      } else {
        out.push(<Line tone={step.contractor ? 'fg' : 'muted'}>{step.contractor ?? t('work.story.award.noFirm')}</Line>);
      }
      // Beside one firm, a sum of several contracts says so (review round 4).
      if (step.contractTaka)
        out.push(
          <Line>
            {step.contracts > 1
              ? t('work.story.award.valueTotal', { n: formatCount(step.contracts, lang), amount: formatTaka(step.contractTaka, lang) })
              : t('work.story.award.value', { amount: formatTaka(step.contractTaka, lang) })}
          </Line>,
        );
      if (step.difference !== null) {
        const share = formatPercent(Math.abs(step.difference), lang);
        out.push(
          <Line tone="muted">
            {Math.abs(step.difference) < SAME ? t('work.story.award.same') : step.difference < 0 ? t('work.story.award.less', { share }) : t('work.story.award.more', { share })}
          </Line>,
        );
      }
      if (step.notifiedAt) out.push(<Line tone="muted">{t('work.story.award.notified', { date: d(step.notifiedAt) })}</Line>);
      if (step.contracts > 1) out.push(<Line tone="muted">{t('work.story.award.contracts', { n: step.contracts })}</Line>);
      break;
    }
    case 'contract': {
      if (step.state !== 'done') break;
      if (step.signedAt) {
        out.push(
          <Line>
            {t('work.story.contract.signed', { date: d(step.signedAt) })}
            {plannedNote(t, lang, step.signedAt, step.plannedSigning)}
          </Line>,
        );
      }
      if (step.plannedStart) out.push(<Line tone="muted">{t('work.story.contract.start', { date: d(step.plannedStart) })}</Line>);
      if (step.plannedCompletion) out.push(<Line tone="muted">{t('work.story.contract.due', { date: d(step.plannedCompletion) })}</Line>);
      break;
    }
    case 'status': {
      switch (step.outcome) {
        case 'completed': {
          out.push(<Line>{step.date ? t('work.story.status.completed', { date: d(step.date) }) : t('work.story.status.completedUndated')}</Line>);
          if (step.lateDays !== null && step.plannedCompletion) {
            const planned = d(step.plannedCompletion);
            out.push(
              <Line tone="muted">
                {step.lateDays > 0
                  ? t('work.story.status.late', { n: step.lateDays, planned })
                  : step.lateDays < 0
                    ? t('work.story.status.early', { n: -step.lateDays, planned })
                    : t('work.story.status.onTime')}
              </Line>,
            );
          }
          break;
        }
        case 'overdue':
          if (step.date && step.daysPast !== null) out.push(<Line>{t('work.story.status.overdue', { date: d(step.date), n: step.daysPast })}</Line>);
          break;
        case 'unpublished':
          if (step.councilUndated) {
            out.push(<Line>{t('work.story.status.councilUndated')}</Line>);
          } else if (step.contractsDone) {
            // One contract says finished, another says nothing: not "no source says anything".
            if (step.plannedCompletion && step.daysPast !== null) out.push(<Line>{t('work.story.status.duePast', { date: d(step.plannedCompletion), n: step.daysPast })}</Line>);
            out.push(<Line>{t('work.story.status.contractsDone', { n: step.contractsDone.of, done: step.contractsDone.done })}</Line>);
          } else {
            out.push(
              <Line>
                {step.plannedCompletion && step.daysPast !== null
                  ? t('work.story.status.unpublished', { date: d(step.plannedCompletion), n: step.daysPast })
                  : t('work.story.status.unpublishedUndated')}
              </Line>,
            );
          }
          break;
        case 'ongoing':
        case 'under_way':
          if (step.outcome === 'ongoing') out.push(<Line>{t('work.story.status.ongoing')}</Line>);
          out.push(
            (step.date ?? step.plannedCompletion) ? (
              <Line>
                {t('work.story.status.due', { date: '' }).trim()} <DateText date={(step.date ?? step.plannedCompletion)!} lang={lang} />
              </Line>
            ) : (
              <Line tone="muted">{t('work.story.status.dueUnknown')}</Line>
            ),
          );
          // A later end from the status source is an extension: the contract's own date is said too.
          if (step.date && step.plannedCompletion && step.date !== step.plannedCompletion) {
            out.push(<Line tone="muted">{t('work.story.status.extended', { planned: d(step.plannedCompletion) })}</Line>);
          }
          break;
        case 'cancelled':
          out.push(<Line>{step.date ? t('work.story.status.cancelledOn', { date: d(step.date) }) : t('work.story.status.cancelled')}</Line>);
          break;
        case 'terminated':
          out.push(<Line>{t('work.story.status.terminated')}</Line>);
          break;
        case 'pending':
          out.push(<Line tone="muted">{t('work.story.status.pending')}</Line>);
          break;
        case 'no_news':
          out.push(<Line>{t('work.story.status.noNews')}</Line>);
          break;
        case 'no_news_order':
          out.push(<Line>{t('work.story.status.noNewsOrder')}</Line>);
          break;
      }
      if (step.source) out.push(<Line tone="muted">{t(`work.story.status.source.${step.source}`)}</Line>);
      break;
    }
  }
  return out;
}

/** The date shown beside a step's title. */
function stepDate(step: StoryStep): string | null {
  if (step.state !== 'done') return null;
  switch (step.key) {
    case 'plan':
      return null;
    case 'tender':
      return step.publishedAt;
    case 'award':
      return step.notifiedAt;
    case 'contract':
      return step.signedAt;
    case 'status':
      return step.outcome === 'completed' || step.outcome === 'cancelled' ? step.date : null;
  }
}

export function StoryTimeline({ steps, lang, t, kinds, className }: StoryTimelineProps) {
  return (
    <ol className={cn('flex flex-col', className)} data-testid="story">
      {steps.map((step, i) => {
        const Icon = STAGE_ICONS[step.stage];
        const colour = stageVar(step.stage);
        const last = i === steps.length - 1;
        const filled = step.state === 'done';
        const lines = facts(step, lang, t);
        const date = stepDate(step);
        const stateLabel = step.state === 'done' ? null : t(`work.story.state.${step.state}`);
        const kind = step.recordId ? kinds[step.recordId] : undefined;
        const nextDone = !last && filled && steps[i + 1].state === 'done';
        return (
          <li key={step.key} data-step={step.key} data-state={step.state} data-stage={step.stage} className="relative flex gap-3 pb-6 last:pb-0">
            {!last && (
              <span
                aria-hidden
                className={cn('absolute top-9 bottom-1 left-[0.9375rem] w-0 border-l-2', nextDone ? 'border-solid' : 'border-dashed')}
                style={{ borderColor: nextDone ? `color-mix(in srgb, ${colour} 45%, var(--line))` : 'var(--line)' }}
              />
            )}
            <span
              aria-hidden
              className={cn(
                'relative z-[1] flex size-8 flex-none items-center justify-center rounded-full',
                filled ? '' : step.state === 'missing' ? 'border-2 border-dashed bg-bg' : 'border-2 border-line bg-bg text-muted',
              )}
              style={filled ? { backgroundColor: colour, color: 'var(--surface)' } : step.state === 'missing' ? { borderColor: `color-mix(in srgb, ${colour} 60%, var(--line))`, color: colour } : undefined}
            >
              {/* A status still to come shows what it is waiting on (under way …), never a borrowed icon. */}
              {(filled || step.state === 'missing' || (step.key === 'status' && step.outcome !== 'pending')) && <Icon className="size-4" strokeWidth={2.25} />}
            </span>
            <div className="min-w-0 flex-1 pt-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <h3 className={cn('text-body font-semibold', filled ? 'text-fg' : 'text-muted')}>{stepTitle(step, t)}</h3>
                  {step.key === 'tender' && step.open && (
                    <span className="rounded-full px-2 text-caption font-medium text-fg" style={{ backgroundColor: `color-mix(in srgb, ${colour} 16%, var(--surface))` }}>
                      {t('work.story.tender.openNow')}
                    </span>
                  )}
                </div>
                {stateLabel ? (
                  <span className={cn('text-small', step.state === 'missing' ? 'font-medium text-fg' : 'text-muted')} data-testid="step-state">
                    {stateLabel}
                  </span>
                ) : (
                  date && <DateText date={date} lang={lang} relative={false} className="text-small text-muted" />
                )}
              </div>
              {lines.length > 0 && <ul className="mt-1 flex flex-col gap-0.5 text-small">{lines.map((line, k) => <Fragment key={k}>{line}</Fragment>)}</ul>}
              {step.recordId && kind && step.state === 'done' && (
                <p className="-my-1 text-caption text-muted">
                  {/* 44 px tall to the finger (DESIGN "Touch targets"; review round 4: it was 16 px). */}
                  <a
                    href={`#record-${step.recordId}`}
                    className="inline-flex min-h-11 items-center text-muted underline decoration-line underline-offset-2 hover:text-accent"
                  >
                    {t('work.story.source', { kind: recordKindLabel(kind, lang), id: step.recordId })}
                  </a>
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

