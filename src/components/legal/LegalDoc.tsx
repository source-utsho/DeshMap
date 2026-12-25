// The body of /privacy and /terms: a title, a short lead, the day the page was last checked against
// the code, a list of its parts and the parts themselves. A server component with no script; the
// words come from each route's content.ts, the marks in them are read by src/lib/legal/text.ts.

import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { legalParts } from '@/lib/legal/text';

/** A paragraph, a bulleted list, or a place for something the page draws itself (the cookie table). */
export type LegalBlock = string | { list: string[] } | { slot: string };

export interface LegalSection {
  id: string;
  title: string;
  body: LegalBlock[];
}

export interface LegalDocProps {
  testId: string;
  title: string;
  lead: string;
  /** A sentence of its own under the lead, when the page has one to say first (sign-up: wording not final). */
  notice?: string;
  checked: string;
  contentsLabel: string;
  sections: LegalSection[];
  slots?: Record<string, ReactNode>;
  /** Links after the last part: the other legal page, corrections. */
  more: { href: string; title: string; body: string }[];
  moreLabel: string;
}

export function LegalText({ text }: { text: string }) {
  return (
    <>
      {legalParts(text).map((p, i) =>
        p.kind === 'link' ? (
          <Link key={i} href={p.href} className="font-medium">
            {p.text}
          </Link>
        ) : p.kind === 'bold' ? (
          <strong key={i} className="font-semibold text-fg">
            {p.text}
          </strong>
        ) : (
          <Fragment key={i}>{p.text}</Fragment>
        ),
      )}
    </>
  );
}

export function LegalDoc({ testId, title, lead, notice, checked, contentsLabel, sections, slots = {}, more, moreLabel }: LegalDocProps) {
  return (
    <article data-testid={testId} className="flex flex-col gap-8">
      <header>
        <h1 className="text-page font-bold text-fg">{title}</h1>
        <p className="mt-3 text-[1.125rem] leading-8 text-fg">{lead}</p>
        {notice && (
          <p className="mt-3 rounded-card border border-line bg-surface p-3 text-small text-fg" data-testid="legal-notice">
            {notice}
          </p>
        )}
        <p className="mt-2 text-small text-muted" data-testid="legal-checked">
          {checked}
        </p>
      </header>

      <nav aria-label={contentsLabel} className="rounded-card border border-line bg-surface p-4">
        <h2 className="text-caption font-semibold text-muted">{contentsLabel}</h2>
        <ol className="mt-2 flex flex-col text-small">
          {sections.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="inline-flex min-h-10 items-center font-medium">
                {s.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {sections.map((s) => (
        <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="scroll-mt-20">
          <h2 id={`${s.id}-h`} className="text-title font-semibold text-fg">
            {s.title}
          </h2>
          <div className="mt-3 flex flex-col gap-3 text-body text-fg">
            {s.body.map((b, i) =>
              typeof b === 'string' ? (
                <p key={i}>
                  <LegalText text={b} />
                </p>
              ) : 'list' in b ? (
                <ul key={i} className="flex list-disc flex-col gap-2 pl-5 marker:text-accent">
                  {b.list.map((line) => (
                    <li key={line}>
                      <LegalText text={line} />
                    </li>
                  ))}
                </ul>
              ) : (
                <Fragment key={i}>{slots[b.slot]}</Fragment>
              ),
            )}
          </div>
        </section>
      ))}

      <nav className="grid grid-cols-1 gap-3 border-t border-line pt-8 sm:grid-cols-2" aria-label={moreLabel}>
        {more.map((link) => (
          <Link key={link.href} href={link.href} className="pressable flex items-center gap-3 rounded-card border border-line bg-surface p-4 no-underline hover:bg-surface-2">
            <span className="min-w-0 flex-1">
              <span className="block text-body font-semibold text-fg">{link.title}</span>
              <span className="block text-small text-muted">{link.body}</span>
            </span>
          </Link>
        ))}
      </nav>
    </article>
  );
}
