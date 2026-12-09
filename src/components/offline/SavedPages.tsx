// The list of pages saved on this device, on the page the service worker shows for a page never
// saved (src/app/offline/page.tsx). The server sends it empty; the worker fills the list when it
// serves the page offline (public/sw.js offlinePage), so it works with no script at all. Hidden
// while empty. Both languages: the offline page is saved once, the language may change later.

import { BookOpen } from 'lucide-react';
import { t } from '@/lib/i18n/messages';

export function SavedPages() {
  return (
    <section data-testid="saved-pages" className="hidden w-full flex-col gap-2 rounded-card border border-line bg-surface p-4 text-left has-[li]:flex">
      <h2 className="flex items-start gap-3 text-card font-semibold text-fg">
        <BookOpen aria-hidden className="mt-1 size-5 flex-none text-accent" />
        <span className="flex flex-col">
          <span lang="bn-BD">{t('bn', 'offline.page.saved')}</span>
          <span lang="en-BD" className="text-small font-normal text-muted">
            {t('en', 'offline.page.saved')}
          </span>
        </span>
      </h2>
      {/* Filled by the service worker: <li><a href="/w/…">title</a></li>, newest first. */}
      <ul
        id="dm-saved-list"
        className="flex flex-col divide-y divide-line [&_a]:block [&_a]:py-2.5 [&_a]:text-small [&_a]:leading-snug [&_a]:font-medium [&_a]:text-accent [&_a]:no-underline [&_a:hover]:underline"
      ></ul>
    </section>
  );
}
