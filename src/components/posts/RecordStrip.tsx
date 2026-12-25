// The strip under a post, "In the record: …" (docs/specs/network-3-posts, SPEC C22): what the
// record says of the post's page, in the parts of that page's own header, as one link to the page.
//
// No hook and nothing of the server's: a page's server part draws it, and so does the phone in the
// feed, from the finished words of src/lib/posts/strip.ts. Never put it inside a <p>: a firm's
// address is a <p> of its own.

import { ChevronRight, History } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { FirmFacts, OfficeFacts, PlaceFacts, WorkFacts } from '@/components/page/facts';
import { stageChipLabel, type Lang, type Translator } from '@/lib/i18n';
import type { Strip } from '@/lib/posts/types';

export interface RecordStripProps {
  strip: Strip;
  lang: Lang;
  /** Knows the words of the namespace `posts`. */
  t: Translator;
}

/** The facts that are running text. Nothing in a strip is a link of its own, so a district is `plain` and its address is not used. */
function words(strip: Exclude<Strip, { kind: 'work' }>): ReactNode {
  switch (strip.kind) {
    case 'place':
      return <PlaceFacts where={strip.where} population={strip.population} />;
    case 'office':
      return <OfficeFacts organization={strip.organization} district={strip.district === null ? null : { name: strip.district, href: strip.href }} plain />;
    case 'firm':
      return <FirmFacts label={strip.label} address={strip.address} />;
    case 'name':
      return strip.name;
  }
}

export function RecordStrip({ strip, lang, t }: RecordStripProps) {
  const lead = <span className="font-medium">{t('posts.strip.record')}</span>;
  return (
    <Link
      href={strip.href}
      className="flex min-h-11 items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-small text-muted no-underline hover:text-fg"
      data-testid="record-strip"
      data-kind={strip.kind}
    >
      {strip.kind === 'work' ? (
        // The box round WorkFacts is taken away, so its chip and type wrap in one row with the rest.
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 [&>.flex]:contents">
          {lead} <WorkFacts stage={strip.stage} planStale={strip.planStale} workType={strip.workType} lang={lang} />
          {strip.thatDay && (
            <span className="inline-flex items-center gap-1.5">
              {' '}
              <History aria-hidden className="size-4 flex-none" />
              {t('posts.strip.thatDay', { stage: stageChipLabel(strip.thatDay.stage, lang, strip.thatDay.planStale) })}
            </span>
          )}
        </div>
      ) : (
        // One sentence: a line may break before the next fact, and an address follows the label.
        <div className="min-w-0 flex-1 break-words [&>.whitespace-nowrap]:inline-block [&>p]:inline">
          {lead} {words(strip)}
        </div>
      )}
      <ChevronRight aria-hidden className="size-4 flex-none" />
    </Link>
  );
}
