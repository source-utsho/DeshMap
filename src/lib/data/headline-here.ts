// A work's headline is built once, for every place it is in: "চট্টগ্রাম ও আরও ১১টি জেলায় খাদ্য ও
// ত্রাণ সামগ্রী" (etl.headline). Inside one of those places' own feed the card leaves its place
// line out, so the headline is the only place a reader sees, and a Gazipur reader's first card
// named Chattogram (review round 5). There the headline names the reader's place: "গাজীপুরসহ
// ১২টি জেলায় …" / "… in Gazipur and 11 other districts". Only when the feed's place is of the
// headline's tier: a place's feed holds a work only when one of its places at the work's best
// precision is in it, so the place is then one of the N + 1. In a section of a larger place
// ("এ ছাড়া গাজীপুর জেলার কোথাও" in Kapasia's feed) the caller passes that place (review round 6).

import { toAsciiDigits, toDigits } from '../format';
import type { PlaceRef } from './types';

const BN_TIER: Partial<Record<PlaceRef['tier'], string>> = { union: 'ইউনিয়নে', upazila: 'উপজেলায়', district: 'জেলায়' };
const EN_TIER: Partial<Record<PlaceRef['tier'], string>> = { union: 'union', upazila: 'upazila', district: 'district' };

export function headlineHere(
  headline: { headlineBn: string | null; headlineEn: string | null },
  place: Pick<PlaceRef, 'tier' | 'nameBn' | 'nameEn'>,
): { headlineBn: string | null; headlineEn: string | null } {
  const bnTier = BN_TIER[place.tier];
  const enTier = EN_TIER[place.tier];
  if (!bnTier || !enTier) return headline;
  let { headlineBn, headlineEn } = headline;
  const bn = headlineBn?.normalize('NFC').match(/^(.+?) ও আরও ([০-৯]+)টি (\S+) (.+)$/u);
  if (bn && bn[3] === bnTier.normalize('NFC') && bn[1] !== place.nameBn.normalize('NFC') && place.nameBn) {
    const n = Number(toAsciiDigits(bn[2])) + 1;
    headlineBn = `${place.nameBn}সহ ${toDigits(String(n), 'bn')}টি ${bn[3]} ${bn[4]}`;
  }
  const en = headlineEn?.match(/^(.+) in (.+?) and (\d+) other (union|upazila|district)s?$/);
  if (en && en[4] === enTier && en[2] !== place.nameEn && place.nameEn) {
    headlineEn = `${en[1]} in ${place.nameEn} and ${en[3]} other ${en[4]}${Number(en[3]) > 1 ? 's' : ''}`;
  }
  return { headlineBn, headlineEn };
}
