// The insides of search results — a place, a work, a firm, an office, a shortcut to a place's
// filtered list, a tender number — shared by the overlay (client) and the /search page (server).
// No hooks: the words come in as `t` (useI18n() in the browser, getT() on the server), so the same
// rows render on both sides. The element around a row (a link, an option) is the caller's.

import { ArrowRight, Building2, CornerDownLeft, HardHat, Hash, MapPin, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import { STAGE_ICONS, WORK_TYPE_ICONS } from '@/components/ui/icons';
import { workHeadline } from '@/components/work/WorkCard';
import type { WorkCardData } from '@/lib/data/types';
import { stageVar } from '@/lib/design/tokens';
import { formatTaka, toDigits } from '@/lib/format';
import { bnInflect, placeName, stageLabel, workTypeLabel, type Lang } from '@/lib/i18n';
import type { Translator } from '@/lib/i18n/core';
import type { ExactResult, IntentResult, NamedResult, PlaceResult } from '@/lib/search/types';
import { Highlight } from './Highlight';

/* ───────────── words ───────────── */

/** Where a place is and how busy: "কাপাসিয়া উপজেলা, গাজীপুর · ৩,০১২টি কাজ · ১২টি খোলা টেন্ডার". */
export function placeLine(place: PlaceResult, lang: Lang, t: Translator): string {
  const parts: string[] = [];
  if (place.parent && place.tier !== 'division') {
    const parent = placeName(place.parent, lang);
    parts.push(place.district ? `${parent}, ${lang === 'bn' ? place.district.nameBn : place.district.nameEn}` : parent);
  }
  if (place.nWorks) parts.push(t('common.count.works', { n: place.nWorks }));
  if (place.nTenderOpen) parts.push(t('search.place.openTenders', { n: place.nTenderOpen }));
  return parts.join(' · ');
}

/** "রাস্তার", "বিদ্যুতের": a Bangla type label in the "of" form (ৎ becomes ত before an ending). */
function bnTypeOf(label: string): string {
  return bnInflect(label.endsWith('ৎ') ? `${label.slice(0, -1)}ত` : label, 'of');
}

/** "কাপাসিয়া উপজেলায় রাস্তার কাজ" / "Road works in Kapasia Upazila"; "Open tenders across Bangladesh". */
export function intentText(intent: IntentResult, lang: Lang, t: Translator): string {
  const where =
    intent.place.placeId === 'BD'
      ? t('search.intent.where.country')
      : t('search.intent.where.place', { place: lang === 'bn' ? placeName(intent.place, 'bn', 'in') : placeName(intent.place, 'en') });
  const label = intent.type ? workTypeLabel(intent.type, lang) : null;
  // In English the type word starts some sentences and sits inside others.
  const type = (first: boolean) => (label === null ? '' : lang === 'bn' ? bnTypeOf(label) : first ? label : label.charAt(0).toLowerCase() + label.slice(1));
  switch (intent.stage) {
    case 'tender_open':
      return label ? t('search.intent.openType', { where, type: type(false) }) : t('search.intent.open', { where });
    case 'under_way':
      return label ? t('search.intent.underWayType', { where, type: type(true) }) : t('search.intent.underWay', { where });
    case 'completed':
      return label ? t('search.intent.completedType', { where, type: type(false) }) : t('search.intent.completed', { where });
    default:
      return t('search.intent.works', { where, type: type(true) });
  }
}

/* ───────────── the row ───────────── */

export interface RowProps {
  icon: LucideIcon;
  /** The icon's colour (a stage colour); muted by default. */
  tint?: string;
  /** An accent row: a shortcut or an exact match. */
  accent?: boolean;
  title: ReactNode;
  /** Lines under the title. */
  lines?: ReactNode[];
  /** At the end of the row: a count, an arrow. */
  trailing?: ReactNode;
  /** Two-line title (works). */
  clampTitle?: boolean;
}

/** One result: icon, title, a line or two under it. Fills whatever element the caller puts it in. */
export function Row({ icon: Icon, tint, accent = false, title, lines = [], trailing, clampTitle = false }: RowProps) {
  return (
    <span className="flex w-full min-w-0 items-start gap-3 text-left">
      <span
        aria-hidden
        className={cn('mt-0.5 flex size-9 flex-none items-center justify-center rounded-full', accent ? 'bg-accent-soft text-accent' : 'bg-surface-2 text-muted')}
        style={tint ? { color: tint, backgroundColor: `color-mix(in srgb, ${tint} 14%, var(--surface))` } : undefined}
      >
        <Icon className="size-[1.125rem]" strokeWidth={2.1} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cn('min-w-0 text-body font-medium break-words text-fg', clampTitle && 'clamp-2')}>{title}</span>
        {lines.filter(Boolean).map((line, i) => (
          <span key={i} className="clamp-2 min-w-0 text-small break-words text-muted">
            {line}
          </span>
        ))}
      </span>
      {trailing && <span className="mt-1.5 flex-none text-muted">{trailing}</span>}
    </span>
  );
}

/* ───────────── kinds ───────────── */

export function PlaceRow({ place, words, lang, t }: { place: PlaceResult; words: string[]; lang: Lang; t: Translator }) {
  const line = placeLine(place, lang, t);
  return (
    <Row
      icon={MapPin}
      title={<Highlight text={placeName(place, lang)} words={words} />}
      lines={[
        line || null,
        place.matched ? (
          <span key="m">
            <Highlight text={t('search.place.alsoWritten', { name: place.matched })} words={words} />
          </span>
        ) : null,
      ]}
    />
  );
}

/** The one line of a work under its headline: stage · value · where. */
export function workMeta(work: WorkCardData, lang: Lang): string {
  const parts = [stageLabel(work.stage, lang)];
  if (work.valueTaka) parts.push(formatTaka(work.valueTaka, lang));
  if (work.place) parts.push(placeName(work.place, lang));
  return parts.join(' · ');
}

/** A work, compact (the overlay): the headline, the official title when the words matched it, and stage · value · place. */
export function WorkRow({ work, words, lang }: { work: WorkCardData; words: string[]; lang: Lang }) {
  const headline = workHeadline(work, lang);
  const title = work.title && work.title !== headline ? work.title : null;
  return (
    <Row
      icon={STAGE_ICONS[work.stage]}
      tint={stageVar(work.stage)}
      clampTitle
      title={<Highlight text={headline} words={words} />}
      lines={[
        title ? (
          <span key="t" className="line-clamp-1">
            <Highlight text={title} words={words} />
          </span>
        ) : null,
        workMeta(work, lang),
      ]}
    />
  );
}

export function FirmRow({ firm, words, t }: { firm: NamedResult; words: string[]; lang?: Lang; t: Translator }) {
  return (
    <Row
      icon={HardHat}
      title={<Highlight text={firm.name} words={words} />}
      lines={[[firm.n > 0 ? t('search.firm.contracts', { n: firm.n }) : null, firm.detail].filter(Boolean).join(' · ') || null]}
    />
  );
}

export function OfficeRow({ office, words, t }: { office: NamedResult; words: string[]; lang?: Lang; t: Translator }) {
  return (
    <Row
      icon={Building2}
      title={<Highlight text={office.name} words={words} />}
      lines={[[office.n > 0 ? t('common.count.works', { n: office.n }) : null, office.detail].filter(Boolean).join(' · ') || null]}
    />
  );
}

export function IntentRow({ intent, lang, t }: { intent: IntentResult; lang: Lang; t: Translator }) {
  const icon = intent.type ? WORK_TYPE_ICONS[intent.type] : intent.stage ? STAGE_ICONS[intent.stage] : MapPin;
  return (
    <Row
      icon={icon}
      accent
      title={intentText(intent, lang, t)}
      lines={[intent.n !== null && intent.n > 0 ? t('common.count.works', { n: intent.n }) : null]}
      trailing={<ArrowRight aria-hidden className="size-4 text-accent" />}
    />
  );
}

export function ExactRow({ exact, lang, t }: { exact: ExactResult; lang: Lang; t: Translator }) {
  const label = exact.via === 'tender' ? t('search.exact.tender', { id: toDigits(exact.id, lang) }) : t('search.exact.record', { id: exact.id });
  return (
    <Row
      icon={Hash}
      accent
      title={label}
      lines={[workHeadline(exact.work, lang), workMeta(exact.work, lang)]}
      trailing={exact.go ? <CornerDownLeft aria-hidden className="size-4" /> : undefined}
    />
  );
}
