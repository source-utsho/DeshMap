// Sign-up counts under the /admin queue while sign-up is on (SPEC B23; card C13): accounts made by
// each way, today in Dhaka and in all, and codes sent against each way's daily stop. Above them, in
// this order, the lines a moderator must act on: the preview sender is on, a way's stop is reached,
// a sender reported a problem. Numbers only — src/lib/auth/counts.ts reads no detail of anybody.

import { UserPlus } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import { MADE_BY, signupCounts, signupNotices, type SignupCounts as Counts, type SignupNotice } from '@/lib/auth/counts';
import type { CodeWay } from '@/lib/auth/send';
import { formatCount, formatTaka } from '@/lib/format';
import type { Lang, Translator } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';

export async function SignupCounts() {
  const { t, lang } = await getT();
  return <SignupCountsView counts={await signupCounts()} t={t} lang={lang} />;
}

/** The card from counts already read: no database, so a unit test can feed it made-up numbers. */
export function SignupCountsView({ counts: c, t, lang }: { counts: Counts; t: Translator; lang: Lang }) {
  const n = (x: number) => formatCount(x, lang);
  const wayWord = (w: CodeWay) => t(`admin.signup.codeWay.${w}`);
  const notice = (x: SignupNotice) => {
    if (x.kind === 'preview') return t('admin.signup.preview', { ways: x.ways.map(wayWord).join(lang === 'bn' ? ' ও ' : ' and ') });
    if (x.kind === 'stopped') return x.max <= 0 ? t('admin.signup.stoppedOff', { way: wayWord(x.way) }) : t('admin.signup.stopped', { way: wayWord(x.way), max: n(x.max) });
    const way = wayWord(x.way);
    if (x.reason === 'balance_low') return t('admin.signup.trouble.balanceLow', { way, balance: formatTaka(x.balance, lang), min: formatTaka(x.min, lang) });
    if (x.reason === 'not_authorised') return t('admin.signup.trouble.notAuthorised', { way });
    if (x.reason === 'balance_not_known') return t('admin.signup.trouble.balanceNotKnown', { way });
    // The count is written by formatCount like every number on the card; the English one/other
    // choice is made on the number itself, since a written "1" is a string to the translator.
    return t('admin.signup.trouble.notKnown', { way, n: x.count === 1 ? 1 : n(x.count) });
  };
  const notices = signupNotices(c);
  const cell = 'px-2 py-1.5 text-right tabular-nums';
  return (
    <section className={cn('rounded-card border bg-surface p-4', notices.length ? 'border-st-overdue' : 'border-line')} data-testid="signup-counts" aria-labelledby="signup-counts-title">
      <div className="flex items-start gap-3">
        <span className="flex size-9 flex-none items-center justify-center rounded-full bg-surface-2 text-muted">
          <UserPlus aria-hidden className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id="signup-counts-title" className="text-small font-semibold text-fg">
            {t('admin.signup.title')}
          </h3>
          <p className="text-caption text-muted">{t('admin.signup.note')}</p>
        </div>
      </div>

      {notices.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1.5" role="alert" data-testid="signup-notices">
          {notices.map((x, i) => (
            <li key={i} className="text-small font-medium text-st-overdue" data-kind={x.kind} data-way={'way' in x ? x.way : x.ways.join(' ')} data-reason={x.kind === 'trouble' ? x.reason : undefined}>
              {notice(x)}
            </li>
          ))}
        </ul>
      )}

      <table className="mt-3 w-full text-small text-fg" data-testid="signup-accounts">
        <caption className="text-left text-caption font-medium text-muted">{t('admin.signup.accounts')}</caption>
        <thead>
          <tr className="text-caption text-muted">
            <th scope="col" className="px-2 py-1 text-left font-medium">
              {t('admin.signup.way')}
            </th>
            <th scope="col" className="px-2 py-1 text-right font-medium">
              {t('admin.signup.today')}
            </th>
            <th scope="col" className="px-2 py-1 text-right font-medium">
              {t('admin.signup.total')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {MADE_BY.map((m) => (
            <tr key={m} data-way={m}>
              <th scope="row" className="px-2 py-1.5 text-left font-normal">
                {t(`admin.signup.made.${m}`)}
              </th>
              <td className={cell} data-col="today">
                {n(c.accounts[m].today)}
              </td>
              <td className={cell} data-col="total">
                {n(c.accounts[m].total)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-4" data-testid="signup-codes">
        <p className="text-caption font-medium text-muted">{t('admin.signup.codes')}</p>
        <ul className="mt-1 flex flex-col gap-1">
          {c.stops.map((s) => (
            <li key={s.way} className="flex flex-wrap items-baseline justify-between gap-x-3 text-small text-fg" data-way={s.way} data-stopped={s.stopped || undefined}>
              <span>{wayWord(s.way)}</span>
              <span className={cn('tabular-nums', s.stopped && 'font-medium text-st-overdue')}>
                {s.transport ? t('admin.signup.ofMax', { n: n(s.sentToday), max: n(s.max) }) : t('admin.signup.noSender')}
              </span>
            </li>
          ))}
        </ul>
        {c.sends.length === 0 ? (
          <p className="mt-2 text-caption text-muted">{t('admin.signup.noCodes')}</p>
        ) : (
          <table className="mt-2 w-full text-small text-fg">
            <thead>
              <tr className="text-caption text-muted">
                <th scope="col" className="px-2 py-1 text-left font-medium">
                  {t('admin.signup.sender')}
                </th>
                <th scope="col" className="px-2 py-1 text-right font-medium">
                  {t('admin.signup.today')}
                </th>
                <th scope="col" className="px-2 py-1 text-right font-medium">
                  {t('admin.signup.total')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {c.sends.map((s) => (
                <tr key={`${s.way}:${s.transport}`} data-way={s.way} data-transport={s.transport}>
                  <th scope="row" className="px-2 py-1.5 text-left font-normal break-words">
                    {wayWord(s.way)} ·{' '}
                    <code lang="en" className="font-mono text-caption">
                      {s.transport}
                    </code>
                    {s.kind !== 'real' && <span className="block text-caption text-muted">{t(`admin.signup.kind.${s.kind}`)}</span>}
                  </th>
                  <td className={cell} data-col="today">
                    {n(s.today)}
                  </td>
                  <td className={cell} data-col="total">
                    {n(s.total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Card C12a moves a deleted account's approved items to an identity no device holds; nothing on
          an item tells it from one sent without an account, so this is said once, here. */}
      <p className="mt-4 text-caption text-muted" data-testid="signup-deleted-note">
        {t('admin.signup.deletedNote')}
      </p>
    </section>
  );
}
