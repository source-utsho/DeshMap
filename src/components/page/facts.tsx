// One line of facts per kind of page (docs/specs/network-3-posts/PLAN.md §2 e): the page's header
// shows it, and so will the strip under a post, so the two cannot differ. The parts are given
// finished words and hold no hook and nothing of the server's: the words of places, offices and
// firms are not sent to the phone, so a strip is worded on the server and only laid out there.
// The functions beside the parts make those words.
//
// A header draws its box of facts whenever it is given an element, even one that draws nothing. So
// `officeWords` and `firmWords` answer null when the record holds no fact: test that first.

import Link from 'next/link';
import type { ReactNode } from 'react';
import { WORK_TYPE_ICONS } from '@/components/ui/icons';
import { StageChip, type StageChipProps } from '@/components/ui/StageChip';
import type { FirmDetail, OfficeDetail, PlaceDetail, PlaceRef } from '@/lib/data';
import { formatCount } from '@/lib/format';
import { placeName, placeTierLabel, workTypeLabel, type Lang, type StageKey, type Translator, type WorkType } from '@/lib/i18n';
import { placePath } from '@/lib/ids';

/**
 * The next fact of the facts line, after a middle dot. In the header the dot stays with the fact it
 * leads. The narrow strip often breaks its line there, and a line would start on a lone dot: so there it is
 * drawn behind a space, which takes no room where a line breaks.
 */
function NextFact({ strip, children }: { strip: boolean; children: ReactNode }) {
  if (strip) {
    return (
      <>
        <span className="fact-dot"> </span>
        <span className="whitespace-nowrap">{children}</span>
      </>
    );
  }
  return (
    <span className="whitespace-nowrap">
      <span aria-hidden className="mx-1.5">
        ·
      </span>
      {children}
    </span>
  );
}

/* ───────────── a work ───────────── */

export interface WorkFactsProps {
  stage: StageKey;
  planStale?: StageChipProps['planStale'];
  workType: WorkType;
  lang: Lang;
}

/** Its stage and its type. Their words are in the glossary, which the phone has. */
export function WorkFacts({ stage, planStale, workType, lang }: WorkFactsProps) {
  const TypeIcon = WORK_TYPE_ICONS[workType];
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <StageChip stage={stage} lang={lang} planStale={planStale} />
      <span className="inline-flex items-center gap-1.5">
        <TypeIcon aria-hidden className="size-4 flex-none" />
        {workTypeLabel(workType, lang)}
      </span>
    </span>
  );
}

/* ───────────── a place ───────────── */

export interface PlaceWords {
  /** What kind of place it is and in what: "Upazila in Gazipur district". */
  where: string;
  /** Null when it is not known. */
  population: string | null;
}

export function placeWords(place: Pick<PlaceDetail, 'tier' | 'population'>, parent: PlaceRef | null, lang: Lang, t: Translator): PlaceWords {
  const where =
    place.tier === 'national'
      ? t('place.subtitle.national')
      : parent && parent.tier !== 'national'
        ? t('place.subtitle.in', { parent: placeName(parent, lang, 'of'), tier: placeTierLabel(place.tier, lang) })
        : placeTierLabel(place.tier, lang);
  const population = place.population !== null && place.population > 0 ? t('place.population', { n: formatCount(place.population, lang) }) : null;
  return { where, population };
}

export interface PlaceFactsProps extends PlaceWords {
  /** On a post's strip, as OfficeFacts has it. */
  plain?: boolean;
}

export function PlaceFacts({ where, population, plain = false }: PlaceFactsProps) {
  return (
    <>
      {where}
      {population && <NextFact strip={plain}>{population}</NextFact>}
    </>
  );
}

/* ───────────── an office ───────────── */

export interface OfficeWords {
  organization: string | null;
  district: { name: string; href: string } | null;
}

/** Null when the record names neither its organisation nor its district. */
export function officeWords(office: Pick<OfficeDetail, 'organization' | 'district'>, lang: Lang): OfficeWords | null {
  const organization = office.organization || null;
  const district = office.district && { name: placeName(office.district, lang), href: placePath(office.district) };
  return organization || district ? { organization, district } : null;
}

export interface OfficeFactsProps extends OfficeWords {
  /** On a post's strip: the district as plain text, for the strip is a link of its own. */
  plain?: boolean;
}

export function OfficeFacts({ organization, district, plain = false }: OfficeFactsProps) {
  const districtFact = district && (plain ? district.name : <Link href={district.href}>{district.name}</Link>);
  return (
    <>
      {organization}
      {organization && districtFact ? <NextFact strip={plain}>{districtFact}</NextFact> : districtFact}
    </>
  );
}

/* ───────────── a firm ───────────── */

export interface FirmWords {
  /** What the address is, for a screen reader. */
  label: string;
  address: string;
}

/** Null when the record gives no address. */
export function firmWords(firm: Pick<FirmDetail, 'address'>, t: Translator): FirmWords | null {
  return firm.address ? { label: t('firm.address'), address: firm.address } : null;
}

export function FirmFacts({ label, address }: FirmWords) {
  return (
    <p className="min-w-0 break-words">
      <span className="sr-only">{label}: </span>
      {address}
    </p>
  );
}
