// The letter's place on the work page (docs/SPEC.md §3 "The letter"): a heading, a line on what it
// is, and the letter behind a disclosure so the page stays short. Server component: it reads the
// facts and sends the panel only the letter's own words (not the whole work namespace).

import { ChevronDown, Mail } from 'lucide-react';
import { I18nProvider } from '@/components/providers/I18nProvider';
import { buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import type { Lang, Translator } from '@/lib/i18n';
import { messagesFor } from '@/lib/i18n/messages';
import { dhakaToday } from './letter';
import { letterFacts, type LetterInput } from './letter-facts';
import { LetterPanel } from './LetterPanel';

export function Letter({ work, lang, t, className }: { work: LetterInput; lang: Lang; t: Translator; className?: string }) {
  const words = Object.fromEntries(Object.entries(messagesFor(lang, ['work']).work ?? {}).filter(([key]) => key.startsWith('letter.') || key.startsWith('money.')));
  return (
    <section aria-labelledby="letter-h" id="letter" className={cn('scroll-mt-20', className)} data-testid="letter">
      <h2 id="letter-h" className="text-title font-semibold text-fg">
        {t('work.letter.heading')}
      </h2>
      <p className="mt-1 text-small text-muted">{t('work.letter.intro')}</p>
      <details className="group mt-3">
        <summary className={buttonClass('soft', 'list-none [&::-webkit-details-marker]:hidden')} data-testid="letter-open">
          <Mail aria-hidden className="size-5" />
          {t('work.letter.open')}
          <ChevronDown aria-hidden className="size-5 transition-transform group-open:rotate-180" />
        </summary>
        <I18nProvider lang={lang} messages={{ work: words }}>
          <LetterPanel facts={letterFacts(work, lang)} today={dhakaToday(new Date())} className="mt-4" />
        </I18nProvider>
      </details>
    </section>
  );
}
