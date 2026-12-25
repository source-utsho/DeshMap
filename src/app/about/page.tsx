// /about — what DeshMap is and what it is not, in plain words (docs/SPEC.md "Routes"). A server
// page with no script of its own. Words: ./content.ts (both languages).

import { ArrowRight, CircleCheck, CircleMinus, HardHat, Newspaper, ShieldCheck, UsersRound } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { PageFrame } from '@/components/shell/PageFrame';
import { Mark } from '@/components/ui/Mark';
import { toDigits } from '@/lib/format';
import { getT } from '@/lib/i18n/server';
import { postsLive } from '@/lib/posts/live';
import { ABOUT_CONTENT } from './content';

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getT();
  return { title: t('about.page.title'), description: ABOUT_CONTENT[lang].meta.description };
}

const WHO_ICONS = [UsersRound, Newspaper, HardHat];

function Heading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="text-title font-semibold text-fg">
      {children}
    </h2>
  );
}

export default async function AboutPage() {
  const { lang, t } = await getT();
  const c = ABOUT_CONTENT[lang];
  const privacy = postsLive() ? [...c.privacy.slice(0, -1), c.privacyPosts] : c.privacy;
  return (
    <PageFrame>
      <article data-testid="about-page" className="flex flex-col gap-10">
        <header>
          <Mark className="size-14" />
          <h1 className="mt-5 text-page font-bold text-fg">{t('about.page.title')}</h1>
          <p className="mt-3 text-[1.125rem] leading-8 text-fg">{c.lead}</p>
        </header>

        <section aria-labelledby="for-h">
          <Heading id="for-h">{c.forTitle}</Heading>
          <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {c.forWho.map((who, i) => {
              const Icon = WHO_ICONS[i] ?? UsersRound;
              return (
                <li key={who.title} className="flex gap-3 rounded-card border border-line bg-surface p-4 sm:block">
                  <span className="inline-flex size-9 flex-none items-center justify-center rounded-full bg-accent-soft text-accent">
                    <Icon aria-hidden className="size-5" />
                  </span>
                  <span className="block min-w-0">
                    <span className="block text-body font-semibold text-fg sm:mt-3">{who.title}</span>
                    <span className="mt-1 block text-small text-muted">{who.body}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-labelledby="is-h">
          <Heading id="is-h">{c.isTitle}</Heading>
          <ul className="mt-4 flex flex-col gap-3" data-testid="about-is">
            {c.is.map((line) => (
              <li key={line} className="flex gap-3 text-body text-fg">
                <CircleCheck aria-hidden className="mt-1 size-5 flex-none text-accent" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="isnot-h">
          <Heading id="isnot-h">{c.isNotTitle}</Heading>
          <ul className="mt-4 flex flex-col divide-y divide-line rounded-card border border-line bg-surface" data-testid="about-is-not">
            {c.isNot.map((item) => (
              <li key={item.title} className="flex gap-3 px-4 py-3.5">
                <CircleMinus aria-hidden className="mt-1 size-5 flex-none text-muted" />
                <span className="min-w-0">
                  <span className="block text-body font-semibold text-fg">{item.title}</span>
                  <span className="mt-0.5 block text-small text-muted">{item.body}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="how-h">
          <Heading id="how-h">{c.howTitle}</Heading>
          <ol className="mt-4 flex flex-col">
            {c.how.map((step, i) => (
              <li key={step.title} className="relative flex gap-4 pb-5 last:pb-0">
                {i < c.how.length - 1 && <span aria-hidden className="absolute top-9 bottom-0 left-[1.125rem] w-px bg-line" />}
                <span aria-hidden className="relative z-10 inline-flex size-9 flex-none items-center justify-center rounded-full border border-line bg-surface text-small font-semibold text-accent">
                  {toDigits(i + 1, lang)}
                </span>
                <span className="min-w-0 pt-1">
                  <span className="block text-body font-semibold text-fg">{step.title}</span>
                  <span className="mt-0.5 block text-small text-muted">{step.body}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-small text-muted">
            {c.howMore}{' '}
            <Link href="/data" className="font-medium">
              {c.more.data}
              <ArrowRight aria-hidden className="ml-1 inline size-4 align-[-0.15em]" />
            </Link>
          </p>
        </section>

        <section aria-labelledby="privacy-h" className="rounded-card border border-line bg-accent-soft/60 p-4 sm:p-5">
          <h2 id="privacy-h" className="flex items-center gap-2 text-title font-semibold text-fg">
            <ShieldCheck aria-hidden className="size-6 flex-none text-accent" />
            {c.privacyTitle}
          </h2>
          <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-small text-fg marker:text-accent">
            {privacy.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="mt-3 text-small">
            <Link href="/privacy" className="font-medium" data-testid="about-privacy">
              {c.privacyMore}
              <ArrowRight aria-hidden className="ml-1 inline size-4 align-[-0.15em]" />
            </Link>
          </p>
        </section>

        <section aria-labelledby="credits-h" data-testid="about-credits">
          <Heading id="credits-h">{c.creditsTitle}</Heading>
          <p className="mt-3 text-body text-fg">{c.credits}</p>
          <p className="mt-3 text-small">
            <Link href="/data#sources" className="font-medium">
              {c.creditsMore}
              <ArrowRight aria-hidden className="ml-1 inline size-4 align-[-0.15em]" />
            </Link>
          </p>
        </section>

        <nav className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label={c.more.data}>
          {[
            { href: '/corrections', title: c.more.corrections, body: c.more.correctionsBody },
            { href: '/data', title: c.more.data, body: c.more.dataBody },
          ].map((link) => (
            <Link key={link.href} href={link.href} className="pressable flex items-center gap-3 rounded-card border border-line bg-surface p-4 no-underline hover:bg-surface-2">
              <span className="min-w-0 flex-1">
                <span className="block text-body font-semibold text-fg">{link.title}</span>
                <span className="block text-small text-muted">{link.body}</span>
              </span>
              <ArrowRight aria-hidden className="size-5 flex-none text-accent" />
            </Link>
          ))}
        </nav>
      </article>
    </PageFrame>
  );
}
