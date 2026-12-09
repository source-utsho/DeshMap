// What a share card says (docs/SPEC.md §10: headline, place, value, stage, DeshMap mark), for a
// work, a place, a firm or an office, in one shape the renderer draws. Read through the data layer;
// words from the share and work namespaces and the glossary. Server only.

import 'server-only';
import { workHeadline } from '@/components/work/WorkCard';
import { miniMapDrawing, placeDrawing, type MiniMapDrawing } from '@/components/work/minimap-data';
import { getFirm, getOffice, getPlaceAncestors, getPlaceSummary, getWork, resolvePlace } from '@/lib/data';
import { stageHex, TOKENS } from '@/lib/design/tokens';
import { daysUntil, formatDate, formatFiscalYear, formatTaka } from '@/lib/format';
import {
  placeName,
  placeTierLabel,
  precisionBadge,
  precisionShape,
  stageDateLabel,
  stageChipLabel,
  isCouncilWorkId,
  valueKindLabel,
  type Lang,
  type StageKey,
} from '@/lib/i18n';
import { t } from '@/lib/i18n/messages';
import { toNumber } from '@/lib/indicators';
import type { CardKind } from '../metadata';
import type { CardIcon } from './icons';

/** The drawing box of the map panel on a card. */
/** The drawing box inside the map panel of a card (the panel is 368 px square; the rest of its width holds the Bangladesh inset). */
export const CARD_MAP_BOX = { width: 296, height: 368 } as const;

export interface CardModel {
  kind: CardKind;
  lang: Lang;
  /** The colour of the leading bar and the chip: the stage's, or the accent. */
  colour: string;
  chip: { label: string; icon: CardIcon; colour: string } | null;
  /** A short line above the title: "উপজেলা · গাজীপুর জেলা", "ঠিকাদারি প্রতিষ্ঠান". */
  eyebrow: string | null;
  title: string;
  /** Where, and how sure (works): "কাপাসিয়া উপজেলা · এই উপজেলার কোথাও". */
  place: { icon: CardIcon; text: string } | null;
  /** The loudest number and what it is. */
  figure: { label: string; value: string } | null;
  /** Up to two short facts beside the figure. */
  facts: string[];
  /** Who: the firm (hard hat) or the office (building). */
  footer: { icon: CardIcon; text: string } | null;
  map: MiniMapDrawing | null;
}

const ACCENT = TOKENS.light.accent;

async function workCard(id: string, lang: Lang): Promise<CardModel | null> {
  const work = await getWork(id);
  if (!work) return null;
  const { card } = work;
  const stage: StageKey = card.stage;
  const contract = toNumber(work.contractTaka);
  const place = card.place ? placeName(card.place, lang) : null;
  const days = card.keyDate ? daysUntil(card.keyDate) : null;
  const party = work.firm ? { icon: 'firm' as const, text: work.firm.name } : work.office ? { icon: 'office' as const, text: work.office.name } : null;
  return {
    kind: 'work',
    lang,
    colour: stageHex(stage, 'light'),
    chip: { label: stageChipLabel(stage, lang, card.planStale), icon: stage, colour: stageHex(stage, 'light') },
    eyebrow: null,
    title: workHeadline(card, lang),
    place: { icon: precisionShape(card.precision), text: place ? `${place} · ${precisionBadge(card.precision, lang)}` : precisionBadge(card.precision, lang) },
    figure:
      contract !== null
        ? { label: valueKindLabel('contract', lang), value: formatTaka(contract, lang) }
        : card.valueTaka
          ? { label: card.valueKind ? valueKindLabel(card.valueKind, lang) : '', value: formatTaka(card.valueTaka, lang) }
          : null,
    facts: card.keyDate ? [`${stageDateLabel(stage, lang, (days ?? 0) < 0, { council: isCouncilWorkId(card.recordId) })} ${formatDate(card.keyDate, lang)}`] : [],
    footer: party,
    map: await miniMapDrawing(work, CARD_MAP_BOX),
  };
}

async function placeCard(id: string, lang: Lang): Promise<CardModel | null> {
  const place = await resolvePlace(id);
  if (!place) return null;
  const [summary, trail] = await Promise.all([getPlaceSummary(place.placeId), getPlaceAncestors(place.placeId)]);
  const parent = trail.at(-1);
  const fy = summary?.fiscalYear ? formatFiscalYear(summary.fiscalYear, lang) : null;
  const figure = summary?.takaFy && fy ? { label: t(lang, 'share.card.place.fyValue', { fy }), value: formatTaka(summary.takaFy, lang) } : null;
  const facts: string[] = [];
  if (summary && fy) facts.push(t(lang, 'share.card.place.worksFy', { fy, n: summary.nWorksFy }));
  if (summary) facts.push(summary.nTenderOpen > 0 ? t(lang, 'share.card.place.open', { n: summary.nTenderOpen }) : t(lang, 'share.card.place.allTime', { n: summary.nWorks }));
  return {
    kind: 'place',
    lang,
    colour: ACCENT,
    chip: null,
    eyebrow: [placeTierLabel(place.tier, lang), parent ? placeName(parent, lang) : null].filter(Boolean).join(' · '),
    title: placeName(place, lang),
    place: null,
    figure,
    facts,
    footer: null,
    map: await placeDrawing(place.placeId, CARD_MAP_BOX),
  };
}

async function firmCard(id: string, lang: Lang): Promise<CardModel | null> {
  const firm = await getFirm(id);
  if (!firm) return null;
  const from = firm.firstSigned?.slice(0, 4);
  const to = firm.lastSigned?.slice(0, 4);
  const facts = [t(lang, 'share.card.firm.contracts', { n: firm.nContracts })];
  if (from && to) {
    facts.push(from === to ? t(lang, 'share.card.firm.year', { year: formatYear(from, lang) }) : t(lang, 'share.card.firm.years', { from: formatYear(from, lang), to: formatYear(to, lang) }));
  }
  return {
    kind: 'firm',
    lang,
    colour: ACCENT,
    chip: null,
    eyebrow: t(lang, 'share.card.firm.label'),
    title: firm.name,
    place: null,
    figure: firm.totalTaka ? { label: t(lang, 'share.card.firm.figure'), value: formatTaka(firm.totalTaka, lang) } : null,
    facts,
    footer: firm.address ? { icon: 'place', text: firm.address } : null,
    map: null,
  };
}

async function officeCard(id: string, lang: Lang): Promise<CardModel | null> {
  const office = await getOffice(id);
  if (!office) return null;
  return {
    kind: 'office',
    lang,
    colour: ACCENT,
    chip: null,
    eyebrow: [t(lang, 'share.card.office.label'), office.district ? placeName(office.district, lang) : null].filter(Boolean).join(' · '),
    title: office.name,
    place: null,
    figure: office.totalTaka ? { label: t(lang, 'share.card.office.figure'), value: formatTaka(office.totalTaka, lang) } : null,
    facts: [t(lang, 'share.card.office.works', { n: office.nWorks })],
    footer: office.organization ? { icon: 'office', text: office.organization } : null,
    map: office.district ? await placeDrawing(office.district.placeId, CARD_MAP_BOX) : null,
  };
}

function formatYear(year: string, lang: Lang): string {
  return lang === 'bn' ? year.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]) : year;
}

/** The card of a work (any member record id), a place (id or slug), a firm or an office; null when there is none. */
export async function cardModel(kind: CardKind, id: string, lang: Lang): Promise<CardModel | null> {
  switch (kind) {
    case 'work':
      return workCard(id, lang);
    case 'place':
      return placeCard(id, lang);
    case 'firm':
      return firmCard(id, lang);
    case 'office':
      return officeCard(id, lang);
  }
}
