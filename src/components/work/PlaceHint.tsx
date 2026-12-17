// "The title names this place" (card PH, docs/DESIGN.md "The place hint"): under the mini-map of a
// work whose title names an institution that an open list may hold. It says so plainly, names up to
// three places with a similar name, and says that nobody has checked and the work is not placed
// there. "Show on map" reloads the page with ?place=<id>, which draws the place as a hollow diamond
// on the mini-map (MiniMap `mark`); the work's own shading and badge never change. A place known
// only from another work's typed pin links to that work; an LGED survey place is named, never drawn
// (its licence waits for the owner). Server component: no JavaScript.

import { MapPin } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/components/ui/cn';
import type { Translator } from '@/lib/i18n';
import { workPath } from '@/lib/ids';
import { hintCase, type PlaceHint as Hint } from '@/lib/loc/hint';

export interface PlaceHintProps {
  hints: Hint[];
  /** The page's address with ?place set (or removed, for null), keeping its other parameters. */
  hrefFor: (featureId: string | null) => string;
  /** The place drawn on the mini-map now, if any. */
  chosen: string | null;
  /** Places that fall on the mini-map (the others are said to be outside it). */
  drawable: Set<string>;
  /** Whether the page has a mini-map at all; without one, nothing is said about drawing. */
  hasMap: boolean;
  /** Where "Know where the work is?" goes (the existing pin contribution); null to leave it out. */
  askHref: string | null;
  t: Translator;
  className?: string;
}

export function PlaceHint({ hints, hrefFor, chosen, drawable, hasMap, askHref, t, className }: PlaceHintProps) {
  if (hints.length === 0) return null;
  return (
    <aside className={cn('rounded-card border border-line bg-surface-2/60 px-4 py-3', className)} aria-labelledby="place-hint-h" data-testid="place-hint">
      <h3 id="place-hint-h" className="text-small font-semibold text-fg">
        {t('loc.hint.title')}
      </h3>
      {hints.map((h) => {
        const kase = hintCase(h);
        return (
          <div key={h.part} className="mt-2" data-testid="place-hint-part" data-case={kase} data-n={h.nPlaces}>
            <p className="text-small text-fg">
              {t('loc.hint.lead', { phrase: h.phrase })}{' '}
              {kase === 'one' ? t('loc.hint.one') : kase === 'some' ? t('loc.hint.some', { n: h.nPlaces }) : t('loc.hint.many', { n: h.nPlaces })}
            </p>
            {h.places.length > 0 && (
              <ul className="mt-1.5 flex flex-col gap-1.5">
                {h.places.map((p) => (
                  <li key={p.featureId} className="text-small" data-testid="place-hint-place" data-source={p.source} data-feature={p.featureId}>
                    <span className="font-semibold break-words text-fg">{p.name}</span>
                    {p.where && <span className="text-muted"> · {p.where}</span>}
                    <span className="block">
                      {p.point && drawable.has(p.featureId) ? (
                        chosen === p.featureId ? (
                          <>
                            <span className="text-muted">{t('loc.hint.shown')} · </span>
                            <Link href={hrefFor(null)} scroll={false} className="tap -my-2 inline-flex items-center font-medium" data-testid="place-hint-hide">
                              {t('loc.hint.hide')}
                            </Link>
                          </>
                        ) : (
                          <Link href={hrefFor(p.featureId)} scroll={false} className="tap -my-2 inline-flex items-center gap-1 font-medium" data-testid="place-hint-show">
                            <MapPin aria-hidden className="size-3.5" />
                            {t('loc.hint.show')}
                          </Link>
                        )
                      ) : p.point ? (
                        hasMap && <span className="text-muted">{t('loc.hint.outside')}</span>
                      ) : p.otherWork ? (
                        <Link href={workPath(p.otherWork)} className="tap -my-2 inline-flex items-center font-medium" data-testid="place-hint-other-work">
                          {t('loc.hint.otherWork')} →
                        </Link>
                      ) : (
                        <span className="text-muted">{t('loc.hint.noPoint')}</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      <p className="mt-2 text-small text-muted" data-testid="place-hint-caveat">
        {t('loc.hint.caveat')}
      </p>
      {askHref && (
        <Link href={askHref} className="tap -my-1 inline-flex items-center text-small font-medium">
          {t('loc.hint.ask')} →
        </Link>
      )}
    </aside>
  );
}

/** The story sheet's one line: the title names a place; the work's page says more. */
export function PlaceHintLine({ hints, href, t, className }: { hints: Hint[]; href: string; t: Translator; className?: string }) {
  if (hints.length === 0) return null;
  return (
    <p className={cn('text-small text-muted', className)} data-testid="place-hint-line">
      {t('loc.hint.lead', { phrase: hints[0].phrase })}{' '}
      <Link href={href} className="font-medium">
        {t('loc.hint.more')} →
      </Link>
    </p>
  );
}
