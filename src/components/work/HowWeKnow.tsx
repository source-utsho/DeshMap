// "How we know where" under a work's small map (docs/LOCATE.md "What is stored and shown",
// docs/DESIGN.md "how sure a position is"): one plain sentence per way DeshMap knows the place it
// shows, and for a purchase the plain fact that there is no building site, who bought it and where
// that office is. The words come from src/lib/loc/how.ts; nothing here shows a coordinate.
// Server component.

import { CircleCheck, Info, MapPinCheck, ShoppingBag } from 'lucide-react';
import Link from 'next/link';
import { contributePath } from '@/lib/contrib/paths';
import { cn } from '@/components/ui/cn';
import type { AboutMark } from '@/lib/data/about';
import type { WorkFull } from '@/lib/data/works';
import type { Lang, Translator } from '@/lib/i18n';
import { officeNameFor } from '@/lib/ai/organizations';
import { aboutLine, howLines, purchaseLines } from '@/lib/loc/how';

export interface HowWeKnowProps {
  work: Pick<WorkFull, 'places' | 'siteKind' | 'office' | 'recordId' | 'sitesHidden' | 'sitesGateOpen'>;
  lang: Lang;
  t: Translator;
  className?: string;
  /**
   * What to say when there is no particular way to tell (an area read from the record's text, the
   * office's place): the story's last part is about this alone and must never be empty (PLAN item 5,
   * X3 check). The work page leaves it out: its map's caption says it just above.
   */
  fallback?: readonly string[];
  /** false where a heading above already says "how we know where" (the story's part). */
  titled?: boolean;
  /** The work's "about here" markers: a sentence each, after how its shaded place is known. */
  about?: readonly AboutMark[];
  /** false where no small map with their marks is shown (the story). */
  aboutMarked?: boolean;
}

export function HowWeKnow({ work, lang, t, className, fallback = [], titled = true, about = [], aboutMarked = true }: HowWeKnowProps) {
  const purchase = work.siteKind === 'purchase';
  const lines = howLines(
    work.places.map((p) => ({
      precision: p.precision,
      evidence: p.evidence,
      source: p.source,
      method: p.method ?? null,
      how: p.how ?? null,
      roadCode: p.roadCode,
      place: p.place,
    })),
    lang,
    t,
  );
  const bought = purchase
    ? purchaseLines(work.office ? { name: officeNameFor(work.office.name, lang) } : null, work.office?.place ?? null, lang, t)
    : [];
  const fallen = !lines.length && !bought.length;
  const shown = [...(fallen ? fallback.filter(Boolean) : lines), ...new Set(about.map((a) => aboutLine(a, lang, t, aboutMarked)))];
  // Citizen confirmation (docs/LOCATE.md method 8): said only while its gate is open.
  const confirmed = work.places.filter((p) => p.basis === 'confirmed' && p.confirm);
  const people = Math.max(0, ...confirmed.map((p) => p.confirm!.yes));
  const answers: string[] = [];
  if (people > 0) answers.push(t('loc.how.confirmed', { n: people }));
  if (work.sitesGateOpen && work.places.some((p) => p.confirm?.outcome === 'review')) answers.push(t('loc.how.review'));
  if (work.sitesHidden) answers.push(t('loc.how.hidden'));
  const canAsk = !purchase && work.places.some((p) => p.placeKey);
  if (!shown.length && !bought.length && !answers.length && !canAsk) return null;
  return (
    <div className={cn('flex flex-col gap-2', className)} data-testid="how-we-know" data-fallback={(fallen && shown.length > 0) || undefined}>
      {bought.length > 0 && (
        <p className="flex items-start gap-2 text-small text-fg" data-testid="how-purchase">
          <ShoppingBag aria-hidden className="mt-0.5 size-4 flex-none text-muted" />
          <span className="min-w-0 break-words">{bought.join(' ')}</span>
        </p>
      )}
      {shown.length > 0 && (
        <div className="flex items-start gap-2 text-small text-muted" data-testid="how-lines">
          <Info aria-hidden className="mt-0.5 size-4 flex-none" />
          <div className="min-w-0">
            {titled && <p className="font-medium text-fg">{t('loc.title')}</p>}
            {shown.map((line) => (
              <p key={line} className="break-words">
                {line}
              </p>
            ))}
          </div>
        </div>
      )}
      {answers.length > 0 && (
        <div className="flex items-start gap-2 text-small text-fg" data-testid="site-answers" data-confirmed={people > 0 || undefined}>
          <CircleCheck aria-hidden className="mt-0.5 size-4 flex-none text-accent" />
          <div className="min-w-0">
            {people > 0 && (
              <p className="font-medium" data-testid="site-confirmed">
                {t('loc.basis.confirmedBy', { n: people })}
              </p>
            )}
            {answers.map((line) => (
              <p key={line} className="break-words text-muted">
                {line}
              </p>
            ))}
          </div>
        </div>
      )}
      {canAsk && (
        <Link href={contributePath(work.recordId, 'confirm')} className="tap inline-flex min-h-11 items-center gap-1.5 self-start text-small font-medium" data-testid="ask-site">
          <MapPinCheck aria-hidden className="size-4" />
          {t('loc.ask.link')}
        </Link>
      )}
    </div>
  );
}
