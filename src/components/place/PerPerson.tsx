import { ChartSection } from '@/components/charts/ChartSection';
import { ComparisonBar, type ComparisonRow } from '@/components/ui/ComparisonBar';
import { StatBlock } from '@/components/ui/StatBlock';
import type { PlaceDetail, PlaceRef, PlaceSummary } from '@/lib/data';
import { formatFiscalYear, formatTakaExact } from '@/lib/format';
import { placeName, placeTierLabel, type AnyPlaceTier, type Lang, type Translator } from '@/lib/i18n';
import { getT } from '@/lib/i18n/server';
import { ordinal } from './rules';

type ChildTier = Exclude<AnyPlaceTier, 'national'>;

function num(v: string | null): number | null {
  if (v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** "জনপ্রতি মূল্যে গাজীপুর জেলার ৫টি উপজেলার মধ্যে ২য়।" — null when there is nothing to rank against. */
function rankSentence(place: PlaceDetail, summary: PlaceSummary, parent: PlaceRef | null, lang: Lang, t: Translator, perPerson: boolean): string | null {
  if (!parent || summary.rankInParent === null || !summary.nSiblings || summary.nSiblings < 2 || place.tier === 'national') return null;
  const tier = place.tier as ChildTier;
  const sentence = t('place.perPerson.rank', {
    by: perPerson ? t('place.perPerson.rankBy.perPerson') : t('place.perPerson.rankBy.taka', { year: formatFiscalYear(summary.prevFiscalYear, lang) }),
    parent: placeName(parent, lang, 'of'),
    count: summary.nSiblings,
    tiers: t(`place.tiers.${tier}`),
    rank: ordinal(summary.rankInParent, lang),
  });
  // The places with no population are not in a ranking per person, and the reader is told so
  // (review round 5: "4th of 12" counted one without a figure).
  return perPerson && summary.nSiblingsLeftOut > 0 ? `${sentence} ${t('place.perPerson.rankLeftOut', { n: summary.nSiblingsLeftOut })}` : sentence;
}

/**
 * Taka per person last fiscal year (the last complete one), against the middle place of the same
 * kind in the parent and in the country (docs/SPEC.md §4): the comparison bar of the UI kit, this
 * place in the accent. Places without a population figure say so and are ranked by value instead.
 */
export async function PerPersonSection({ place, summary, parent }: { place: PlaceDetail; summary: PlaceSummary; parent: PlaceRef | null }) {
  const { lang, t } = await getT();
  const year = formatFiscalYear(summary.prevFiscalYear, lang);
  const mine = num(summary.takaPerPersonPrevFy);
  const money = (v: number) => formatTakaExact(Math.round(v), lang);

  if (place.tier === 'national') {
    return (
      <ChartSection id="per-person" title={t('place.perPerson.heading')} note={t('place.perPerson.note', { year })}>
        <StatBlock label={t('place.perPerson.national')} value={mine === null ? t('place.perPerson.missing') : money(mine)} />
      </ChartSection>
    );
  }

  const tier = place.tier as ChildTier;
  const tierWord = lang === 'en' ? placeTierLabel(tier, 'en').toLowerCase() : placeTierLabel(tier, 'bn');
  const rank = rankSentence(place, summary, parent, lang, t, mine !== null);

  if (mine === null) {
    return (
      <ChartSection id="per-person" title={t('place.perPerson.heading')}>
        <p className="text-small text-muted">{t('place.perPerson.none')}</p>
        {rank && <p className="text-body text-fg">{rank}</p>}
      </ChartSection>
    );
  }

  const parentMedian = num(summary.parentMedianPerPersonPrevFy);
  const nationalMedian = num(summary.nationalMedianPerPersonPrevFy);
  const rows: ComparisonRow[] = [{ label: placeName(place, lang), value: mine, display: money(mine), highlight: true }];
  // A division's parent is the country: its middle and the country's middle are the same figure.
  if (parent && parent.tier !== 'national') {
    rows.push({ label: t('place.perPerson.parentMedian', { parent: placeName(parent, lang, 'of'), tier: tierWord }), value: parentMedian, display: parentMedian === null ? '' : money(parentMedian) });
  }
  rows.push({ label: t('place.perPerson.nationalMedian', { tier: tierWord }), value: nationalMedian, display: nationalMedian === null ? '' : money(nationalMedian) });

  return (
    <ChartSection
      id="per-person"
      title={t('place.perPerson.heading')}
      note={t('place.perPerson.note', { year })}
      footnote={<p>{t('place.perPerson.median', { tiers: t(`place.tiersPlain.${tier}`) })}</p>}
    >
      <ComparisonBar rows={rows} label={t('place.perPerson.label')} missingText={t('place.perPerson.missing')} />
      {rank && (
        <p className="text-body text-fg" data-testid="rank-sentence">
          {rank}
        </p>
      )}
    </ChartSection>
  );
}
