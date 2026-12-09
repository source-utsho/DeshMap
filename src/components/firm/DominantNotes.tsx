import Link from 'next/link';
import { ChartSection } from '@/components/charts/ChartSection';
import { Rich } from '@/components/place/Rich';
import { slot } from '@/components/place/slots';
import { IndicatorNote } from '@/components/ui/IndicatorNote';
import type { DominantNote } from '@/lib/data/profiles';
import { formatCount, formatFiscalYear, formatPercent } from '@/lib/format';
import type { Lang, Translator } from '@/lib/i18n';
import { firmPath, officePath, workPath } from '@/lib/ids';

const SHOWN = 2;

/**
 * The dominant-firm indicator (docs/SPEC.md §7) where it concerns this firm or this office: one
 * calm note per fiscal year and counterpart, with the numbers, the rule one tap away, and the
 * contract the numbers come from. Never an accusation: the wording is the indicator's own.
 */
export function DominantNotes({ notes, side, lang, t }: { notes: DominantNote[]; side: 'firm' | 'office'; lang: Lang; t: Translator }) {
  if (notes.length === 0) return null;
  const note = (n: DominantNote) => {
    const values = {
      year: formatFiscalYear(n.fiscalYear, lang),
      share: formatPercent(n.share, lang),
      firmContracts: formatCount(n.firmContracts, lang),
      officeContracts: formatCount(n.officeContracts, lang),
    };
    const sentence =
      side === 'firm' ? t('firm.dominant.fact', { ...values, office: slot('who') }) : t('office.dominant.fact', { ...values, firm: slot('who') });
    const who = side === 'firm' ? <Link href={officePath(n.office.id)}>{n.office.name}</Link> : <Link href={firmPath(n.firm.id)}>{n.firm.name}</Link>;
    return (
      <IndicatorNote
        key={`${n.fiscalYear}-${n.firm.id}-${n.office.id}`}
        code="dominant_firm"
        lang={lang}
        source={
          <Link href={workPath(n.recordId)}>
            {side === 'firm' ? t('firm.dominant.source') : t('office.dominant.source')}: <span className="font-mono">{n.recordId}</span>
          </Link>
        }
      >
        <Rich text={sentence} parts={{ who }} />
      </IndicatorNote>
    );
  };
  const rest = notes.slice(SHOWN);
  return (
    <ChartSection id="dominant" title={side === 'firm' ? t('firm.dominant.heading') : t('office.dominant.heading')}>
      <div className="flex flex-col gap-3" data-testid="dominant-notes">
        {notes.slice(0, SHOWN).map(note)}
        {rest.length > 0 && (
          <details className="group flex flex-col gap-3">
            <summary className="tap inline-flex list-none items-center text-small font-medium text-accent [&::-webkit-details-marker]:hidden">
              {side === 'firm' ? t('firm.dominant.more', { n: rest.length }) : t('office.dominant.more', { n: rest.length })}
            </summary>
            <div className="mt-1 flex flex-col gap-3">{rest.map(note)}</div>
          </details>
        )}
      </div>
    </ChartSection>
  );
}
