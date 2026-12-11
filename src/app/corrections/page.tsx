// /corrections (docs/SPEC.md §7, routes): how to ask for a correction or reply to an indicator.
// Mistakes in an official record are corrected at the source (the office), and the page says how;
// mistakes DeshMap makes itself (place, type, headline, linking, an indicator's numbers) are sent
// with the form below, stored in app.correction_request for the moderators (./request.ts). The form
// works without JavaScript. Every indicator and every work page links here with ?record=&indicator=.

import { CheckCircle2 } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageFrame } from '@/components/shell/PageFrame';
import { buttonClass } from '@/components/ui/Button';
import { WorkCard } from '@/components/work/WorkCard';
import { getWork } from '@/lib/data';
import { sql } from '@/lib/db';
import { formatDate } from '@/lib/format';
import { indicatorName, isIndicatorCode } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { currentIdentity } from '@/lib/identity';
import { workPath } from '@/lib/ids';
import { parseRecordId } from '@/lib/ids/record';
import { sendCorrection } from './actions';
import { correctionsContent } from './content';
import { MESSAGE_MAX, MESSAGE_MIN, ownRequests, ROLES, TOPICS, type RequestError } from './request';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const ERRORS = ['message_short', 'message_long', 'record', 'invalid', 'rate', 'blocked'] as const;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t('about.corrections.title') };
}

function Prose({ paragraphs }: { paragraphs: string[] }) {
  return (
    <>
      {paragraphs.map((p) => (
        <p key={p} className="mt-2 text-body text-fg">
          {p}
        </p>
      ))}
    </>
  );
}

const RADIO = 'flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2 text-small text-fg has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent';

export default async function CorrectionsPage({ searchParams }: Props) {
  const query = await searchParams;
  const { lang, t } = await getT();
  const c = correctionsContent(lang);

  const recordParam = one(query.record);
  const record = parseRecordId(recordParam)?.id ?? null;
  const work = record ? await getWork(record) : null;
  const indicatorParam = one(query.indicator);
  // An indicator is named only when the work really has it (a link can be typed by hand).
  const indicator = isIndicatorCode(indicatorParam) && (!work || work.indicators.some((i) => i.code === indicatorParam)) ? indicatorParam : null;
  const errorParam = one(query.error);
  const error = (ERRORS as readonly string[]).includes(errorParam ?? '') ? (errorParam as RequestError | 'rate' | 'blocked') : null;
  const sent = one(query.sent) === '1';
  const identity = await currentIdentity();
  const mine = identity ? await ownRequests(sql, identity.identityId, 5) : [];
  const topic = indicator ? 'indicator' : 'place';

  return (
    <PageFrame>
      <article data-testid="corrections-page">
        <h1 className="text-page font-bold text-fg">{t('about.corrections.title')}</h1>
        <p className="mt-3 text-body text-fg">{c.intro}</p>

        {sent && (
          <div id="sent" role="status" className="mt-5 flex gap-3 rounded-card border border-accent bg-accent-soft p-4" data-testid="correction-sent">
            <CheckCircle2 aria-hidden className="mt-0.5 size-5 flex-none text-accent" />
            <div>
              <p className="text-body font-semibold text-fg">{c.sentTitle}</p>
              <p className="mt-0.5 text-small text-fg">{c.sentBody}</p>
              {work && (
                <Link href={workPath(work.recordId)} className="tap -my-2 mt-0 inline-flex items-center text-small font-medium">
                  {c.backToWork} →
                </Link>
              )}
            </div>
          </div>
        )}

        <section aria-labelledby="source-h" className="mt-8">
          <h2 id="source-h" className="text-title font-semibold text-fg">
            {c.sourceHeading}
          </h2>
          <Prose paragraphs={c.sourceBody} />
        </section>

        <section aria-labelledby="ours-h" className="mt-8">
          <h2 id="ours-h" className="text-title font-semibold text-fg">
            {c.oursHeading}
          </h2>
          <p className="mt-2 text-body text-fg">{c.oursBody}</p>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-6 text-body text-fg marker:text-muted">
            {c.oursList.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="reply-h" className="mt-8">
          <h2 id="reply-h" className="text-title font-semibold text-fg">
            {c.replyHeading}
          </h2>
          <Prose paragraphs={c.replyBody} />
        </section>

        <section aria-labelledby="form-h" id="form" className="mt-8 scroll-mt-20 rounded-card border border-line bg-surface p-4 sm:p-5">
          <h2 id="form-h" className="text-title font-semibold text-fg">
            {c.formHeading}
          </h2>
          <p className="mt-1 text-small text-muted">{c.formPrivacy}</p>

          {work && (
            <div className="mt-4" data-testid="correction-about">
              <p className="mb-2 text-small font-medium text-muted">{c.about}</p>
              <WorkCard work={work.card} lang={lang} headingLevel="h3" />
              {indicator && <p className="mt-2 text-small text-fg">{c.aboutIndicator.replace('{name}', indicatorName(indicator, lang))}</p>}
            </div>
          )}

          {error && (
            <p role="alert" className="mt-4 rounded-xl border border-st-overdue/40 bg-surface-2 px-3 py-2 text-small text-fg" data-testid="correction-error">
              {c.errors[error]}
            </p>
          )}

          <form action={sendCorrection} className="mt-4 flex flex-col gap-5" data-testid="correction-form">
            <input type="hidden" name="lang" value={lang} />
            {indicator && <input type="hidden" name="indicator" value={indicator} />}
            {work ? (
              <input type="hidden" name="record" value={work.recordId} />
            ) : (
            <div>
              <label htmlFor="correction-record" className="text-small font-medium text-fg">
                {c.recordLabel}
              </label>
              <input
                id="correction-record"
                name="record"
                defaultValue={record ?? recordParam ?? ''}
                inputMode="text"
                autoComplete="off"
                spellCheck={false}
                maxLength={60}
                aria-describedby="correction-record-hint"
                className="mt-1.5 block h-12 w-full rounded-xl border border-line bg-bg px-3 font-mono text-body text-fg placeholder:text-muted focus-visible:border-accent"
              />
              <p id="correction-record-hint" className="mt-1 text-caption text-muted">
                {c.recordHint}
              </p>
            </div>
            )}

            <fieldset>
              <legend className="text-small font-medium text-fg">{c.topicLabel}</legend>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {TOPICS.map((key) => (
                  <label key={key} className={RADIO}>
                    <input type="radio" name="topic" value={key} defaultChecked={key === topic} required className="size-5 flex-none accent-[var(--accent)]" />
                    {c.topics[key]}
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-small font-medium text-fg">{c.roleLabel}</legend>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {ROLES.map((key) => (
                  <label key={key} className={RADIO}>
                    <input type="radio" name="role" value={key} defaultChecked={key === 'resident'} required className="size-5 flex-none accent-[var(--accent)]" />
                    {c.roles[key]}
                  </label>
                ))}
              </div>
            </fieldset>

            <div>
              <label htmlFor="correction-message" className="text-small font-medium text-fg">
                {c.messageLabel}
              </label>
              <textarea
                id="correction-message"
                name="message"
                required
                minLength={MESSAGE_MIN}
                maxLength={MESSAGE_MAX}
                rows={5}
                aria-describedby="correction-message-hint"
                className="mt-1.5 block w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-body text-fg focus-visible:border-accent"
              />
              <p id="correction-message-hint" className="mt-1 text-caption text-muted">
                {c.messageHint}
              </p>
            </div>

            <button type="submit" className={buttonClass('primary', 'w-full sm:w-auto sm:self-start')} data-testid="correction-submit">
              {c.submit}
            </button>
          </form>
        </section>

        <section aria-labelledby="next-h" className="mt-8">
          <h2 id="next-h" className="text-title font-semibold text-fg">
            {c.nextHeading}
          </h2>
          <Prose paragraphs={c.nextBody} />
        </section>

        {mine.length > 0 && (
          <section aria-labelledby="mine-h" className="mt-8" data-testid="correction-mine" data-dm-private="">
            <h2 id="mine-h" className="text-title font-semibold text-fg">
              {c.mineHeading}
            </h2>
            <ul className="mt-3 flex flex-col divide-y divide-line rounded-card border border-line bg-surface">
              {mine.map((r) => (
                <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 py-3 text-small">
                  <span className="text-fg">
                    {c.topics[r.topic]}
                    {r.recordId && <span className="ml-2 font-mono text-caption text-muted">{r.recordId}</span>}
                  </span>
                  <span className="text-muted">
                    {formatDate(r.createdAt, lang)} · <span className="font-medium text-fg">{c.status[r.status]}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>
    </PageFrame>
  );
}
