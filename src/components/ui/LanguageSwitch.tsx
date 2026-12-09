'use client';

import { useI18n } from '@/components/providers/I18nProvider';
import { changeLanguageLabel, languageName, LANGS, type Lang } from '@/lib/i18n';
import { cn } from './cn';

function go(event: React.MouseEvent<HTMLAnchorElement>, lang: Lang) {
  // The plain href (?lang=en) works without script but would drop the rest of the query, where the
  // map keeps its filters. With script, keep everything and change only the language.
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
  event.preventDefault();
  const url = new URL(window.location.href);
  url.searchParams.set('lang', lang);
  window.location.assign(url);
}

export interface LanguageSwitchProps {
  /** 'both' shows বাংলা | English; 'other' shows only the language you are not reading. */
  variant?: 'both' | 'other';
  className?: string;
}

/**
 * Bangla / English. Each name is written in its own language so it can be found by someone who
 * cannot read the other. The choice is the `lang` cookie, set by the request gate from ?lang=.
 */
export function LanguageSwitch({ variant = 'both', className }: LanguageSwitchProps) {
  const { lang } = useI18n();

  if (variant === 'other') {
    const other: Lang = lang === 'bn' ? 'en' : 'bn';
    return (
      <a
        href={`?lang=${other}`}
        hrefLang={other}
        lang={other}
        onClick={(e) => go(e, other)}
        aria-label={`${changeLanguageLabel(other)}: ${languageName(other)}`}
        data-testid="lang-switch"
        className={cn(
          // 36px to the eye, 46px to the finger: the pseudo-element (inside the 1 px border) extends the target, above the
          // line below it (review round 4: the next line took the lower 4 px).
          "pressable relative z-10 inline-flex h-9 flex-none items-center justify-center rounded-full border border-line bg-surface px-3.5 text-small font-medium text-fg no-underline after:absolute after:-inset-1.5 after:content-[''] hover:bg-surface-2",
          className,
        )}
      >
        {languageName(other)}
      </a>
    );
  }

  return (
    <nav aria-label={changeLanguageLabel(lang)} className={cn('inline-flex rounded-full bg-surface-2 p-1', className)}>
      {LANGS.map((code) => (
        <a
          key={code}
          href={`?lang=${code}`}
          hrefLang={code}
          lang={code}
          onClick={(e) => go(e, code)}
          aria-current={code === lang ? 'true' : undefined}
          data-testid={`lang-${code}`}
          className={cn(
            'pressable inline-flex h-11 min-w-20 items-center justify-center rounded-full px-4 text-small font-medium no-underline',
            code === lang ? 'bg-surface text-fg shadow-[0_0_0_1px_var(--line)]' : 'text-muted hover:text-fg',
          )}
        >
          {languageName(code)}
        </a>
      ))}
    </nav>
  );
}
