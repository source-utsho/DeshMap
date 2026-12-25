// "About here" in words (docs/specs/about-here/SPEC.md §4): the block under the work page's small map,
// in place of the place hint, and the one place line the map's preview and the story share. Two
// readers agreed which institution the work is at and one list gives that institution's position:
// the words name the institution as the list does, say it is not exact and that nobody checked it,
// and never promise a distance. Nothing here shows a coordinate, a feature id or a reader's label.
// Server components: no JavaScript. Without markers they render nothing.

import Link from 'next/link';
import { aboutCredits, aboutPlaceFacts } from '@/components/story/story-facts';
import { cn } from '@/components/ui/cn';
import { contributePath } from '@/lib/contrib/paths';
import type { AboutMark } from '@/lib/data/about';
import type { Lang, Translator } from '@/lib/i18n';
import { aboutKind, aboutLead } from '@/lib/loc/how';
import { correctionPath } from './IndicatorList';

interface AboutProps {
  marks: readonly AboutMark[];
  lang: Lang;
  t: Translator;
  className?: string;
}

const linkClass = 'tap -my-1 inline-flex items-center text-small font-medium';

export function AboutHere({ marks, recordId, sourceUrl, lang, t, className }: AboutProps & { recordId: string; /** The official page of the work's own record; null when it has none. */ sourceUrl: string | null }) {
  if (marks.length === 0) return null;
  return (
    <aside className={cn('rounded-card border border-line bg-surface-2/60 px-4 py-3', className)} aria-labelledby="about-here-h" data-testid="about-here">
      <h3 id="about-here-h" className="text-small font-semibold text-fg">
        {t('loc.about.name')}
      </h3>
      {marks.map((m) => {
        const details = [aboutKind(m, t), ...new Set([m.unionName, m.upazilaName])].filter(Boolean).join(' · ');
        return (
          <div key={m.part} className="mt-2 text-small" data-testid="about-here-part" data-list={m.list}>
            <p className="break-words text-fg">{aboutLead(m, lang, t)}</p>
            {details && <p className="break-words text-muted">{details}</p>}
          </div>
        );
      })}
      <p className="mt-2 text-small text-muted" data-testid="about-here-caveat">
        {t('loc.about.caveat')}
      </p>
      <Credits credits={aboutCredits(marks, t)} className="mt-2" />
      <ul className="mt-2 flex flex-col gap-2" data-testid="about-here-links">
        <li>
          <Link href={contributePath(recordId, 'pin')} className={linkClass}>
            {t('loc.about.ask')} →
          </Link>
        </li>
        <li>
          <Link href={correctionPath(recordId)} className={linkClass}>
            {t('loc.about.wrong')} →
          </Link>
        </li>
        <li>
          {sourceUrl ? (
            <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className={linkClass}>
              {t('common.action.viewSource')} →
            </a>
          ) : (
            <a href="#records" className={linkClass}>
              {t('work.records.heading')} →
            </a>
          )}
        </li>
      </ul>
    </aside>
  );
}

/** "About here, not exact · Kapasia High School (NSDI) · Not checked on the ground", with the lists' credits. */
export function AboutPlaceLine({ marks, lang, t, className }: AboutProps) {
  const facts = aboutPlaceFacts(marks, lang, t);
  if (!facts) return null;
  return (
    <div className={cn('text-small text-muted', className)} data-testid="about-place-line">
      <p className="break-words">
        <strong className="font-semibold text-fg">{facts.notExact}</strong> · {[...facts.at, facts.notChecked].join(' · ')}
      </p>
      <Credits credits={facts.credits} className="mt-0.5" />
    </div>
  );
}

function Credits({ credits, className }: { credits: string[]; className?: string }) {
  return (
    <div className={cn('text-caption text-muted', className)} data-testid="about-here-credit">
      {credits.map((c) => (
        <p key={c}>{c}</p>
      ))}
    </div>
  );
}
