// Builds the props of the year chart on the server: the fiscal years shown (scales.ts yearSeries),
// every figure formatted in the page's language, the folded years as table rows. The chart itself
// is a client component and receives only strings and numbers.

import { formatCount, formatFiscalYear, formatTaka } from '@/lib/format';
import { uiWord, type Lang, type Translator } from '@/lib/i18n';
import { fyShort, labelTier, yearSeries, type YearAmount } from './scales';
import type { YearChartBar, YearChartLabels, YearChartRow } from './YearChart';

export interface YearChartInput {
  rows: { fiscalYear: string; nWorks: number; taka: string | null }[];
  lang: Lang;
  t: Translator;
  /** The current fiscal year, "2026-27": the last column, drawn as partial. */
  current: string;
  /** What is counted: works, or (firm page) contracts. */
  unit: 'works' | 'contracts';
  /** The works of one year, e.g. the place's feed filtered by fiscal year. */
  hrefFor?: (fiscalYear: string) => string;
  span?: number;
}

export function yearChartProps({ rows, lang, t, current, unit, hrefFor, span = 15 }: YearChartInput): {
  bars: YearChartBar[];
  extraRows: YearChartRow[];
  labels: YearChartLabels;
  defaultKey?: string;
} {
  const amounts: YearAmount[] = rows.map((r) => ({ key: r.fiscalYear, n: r.nWorks, taka: r.taka === null ? 0 : Number(r.taka) }));
  const series = yearSeries(amounts, { current, span });
  const count = (n: number) => (unit === 'works' ? t('common.count.works', { n }) : t('place.parties.contracts', { n }));
  const money = (taka: number, n: number) => (taka > 0 ? formatTaka(taka, lang) : n > 0 ? uiWord('moneyNotPublished', lang) : formatTaka(0, lang));
  const bars: YearChartBar[] = series.bars.map((b, i) => ({
    key: b.key,
    label: formatFiscalYear(b.key, lang),
    short: fyShort(b.key, lang),
    n: b.n,
    taka: b.taka,
    partial: b.partial,
    nText: count(b.n),
    nNumber: formatCount(b.n, lang),
    takaText: money(b.taka, b.n),
    tier: labelTier(i, series.bars.length),
    href: hrefFor && b.n > 0 ? hrefFor(b.key) : undefined,
  }));
  const first = series.bars[0]?.key;
  const extraRows: YearChartRow[] = [];
  if (series.before.n > 0) {
    extraRows.push({ label: first ? t('place.chart.before', { year: formatFiscalYear(first, lang) }) : t('place.chart.noYear'), nNumber: formatCount(series.before.n, lang), takaText: money(series.before.taka, series.before.n) });
  }
  if (series.after.n > 0) {
    extraRows.push({ label: t('place.chart.after', { year: formatFiscalYear(current, lang) }), nNumber: formatCount(series.after.n, lang), takaText: money(series.after.taka, series.after.n) });
  }
  if (series.unknown.n > 0) {
    extraRows.push({ label: t('place.chart.noYear'), nNumber: formatCount(series.unknown.n, lang), takaText: money(series.unknown.taka, series.unknown.n) });
  }
  const outside = series.before.n + series.after.n + series.unknown.n;
  const labels: YearChartLabels = {
    measure: t('place.chart.measure'),
    taka: t('place.chart.taka'),
    count: t('place.chart.count'),
    pickYear: t('place.chart.pickYear'),
    partial: t('place.chart.partial'),
    table: t('place.chart.table'),
    year: t('place.chart.year'),
    works: unit === 'works' ? t('place.chart.works') : t('place.chart.contracts'),
    value: t('place.chart.value'),
    highest: t('place.chart.highest'),
    seeYear: hrefFor ? t('place.years.seeYear') : undefined,
    outside: outside > 0 ? t('place.chart.outside', { n: outside }) : undefined,
    empty: t('place.chart.empty'),
  };
  return { bars, extraRows, labels };
}
