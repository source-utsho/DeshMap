// "How we know where" under a work's small map (docs/LOCATE.md "What is stored and shown",
// docs/DESIGN.md "how sure a position is"): one plain sentence per way DeshMap knows the place it
// shows, and for a purchase the plain fact that there is no building site, who bought it and where
// that office is. The words come from src/lib/loc/how.ts; nothing here shows a coordinate.
// Server component.

import { Info, ShoppingBag } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import type { WorkFull } from '@/lib/data/works';
import type { Lang, Translator } from '@/lib/i18n';
import { officeNameFor } from '@/lib/ai/organizations';
import { howLines, purchaseLines } from '@/lib/loc/how';

export interface HowWeKnowProps {
  work: Pick<WorkFull, 'places' | 'siteKind' | 'office'>;
  lang: Lang;
  t: Translator;
  className?: string;
}

export function HowWeKnow({ work, lang, t, className }: HowWeKnowProps) {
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
  if (!lines.length && !bought.length) return null;
  return (
    <div className={cn('flex flex-col gap-2', className)} data-testid="how-we-know">
      {bought.length > 0 && (
        <p className="flex items-start gap-2 text-small text-fg" data-testid="how-purchase">
          <ShoppingBag aria-hidden className="mt-0.5 size-4 flex-none text-muted" />
          <span className="min-w-0 break-words">{bought.join(' ')}</span>
        </p>
      )}
      {lines.length > 0 && (
        <div className="flex items-start gap-2 text-small text-muted" data-testid="how-lines">
          <Info aria-hidden className="mt-0.5 size-4 flex-none" />
          <div className="min-w-0">
            <p className="font-medium text-fg">{t('loc.title')}</p>
            {lines.map((line) => (
              <p key={line} className="break-words">
                {line}
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
