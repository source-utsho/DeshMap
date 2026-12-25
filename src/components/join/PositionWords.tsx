'use client';

// The position controls' words in the join sheet (cards C8 b, C9 b). Their labels are the contrib
// keys /privacy reads too (contrib.position.*), and the sheet carries only the join words; the
// contrib words come in their own chunk, only in the language being read (as CameraPane's do),
// when the area step is drawn. Until they come, a stand-in of the button's height holds the place.
// The account page sends the contrib words with the page and needs none of this.

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { I18nProvider, useI18n } from '@/components/providers/I18nProvider';
import type { Lang } from '@/lib/i18n';
import type { Message } from '@/lib/i18n/core';

type Words = Record<string, Message>;

const loaded = new Map<Lang, Promise<Words>>();

function contribWords(lang: Lang): Promise<Words> {
  let p = loaded.get(lang);
  if (!p) {
    p = (lang === 'bn' ? import('@/lib/i18n/messages/bn/contrib') : import('@/lib/i18n/messages/en/contrib')).then((m) => m.contrib);
    p.catch(() => loaded.delete(lang));
    loaded.set(lang, p);
  }
  return p;
}

export function PositionWords({ children, holder = 'h-12' }: { children: ReactNode; holder?: string }) {
  const { lang } = useI18n();
  const [words, setWords] = useState<{ lang: Lang; contrib: Words } | null>(null);
  useEffect(() => {
    let live = true;
    contribWords(lang).then(
      (contrib) => live && setWords({ lang, contrib }),
      // No words, no controls: the search above still works.
      () => {},
    );
    return () => {
      live = false;
    };
  }, [lang]);
  const messages = useMemo(() => (words ? { contrib: words.contrib } : null), [words]);
  if (!messages || words?.lang !== lang) return <div aria-hidden className={`${holder} rounded-full bg-surface-2`} />;
  return (
    <I18nProvider lang={lang} messages={messages}>
      {children}
    </I18nProvider>
  );
}
