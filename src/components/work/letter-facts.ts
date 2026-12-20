// The facts a letter gives about a work (docs/SPEC.md §3 "The letter"), read on the server. Only
// fields the work page already shows (docs/DATA.md §2) go in, read through publishedFields so both
// agree; nothing is guessed. Kept apart from letter.ts so the phone's bundle does not carry the
// field reader or the office-name table.

import { officeNameFor } from '@/lib/ai/organizations';
import type { WorkFull } from '@/lib/data/works';
import type { Lang } from '@/lib/i18n';
import { toNumber } from '@/lib/indicators';
import { printedAmount, publishedFields, publishedText, type FieldValue } from './fields';
import { LETTER_DATES, type LetterDateKey, type LetterFacts, type LetterValue } from './letter';

export type LetterInput = Pick<
  WorkFull,
  'recordId' | 'titleEn' | 'titleBn' | 'records' | 'office' | 'firm' | 'estimateTaka' | 'contractTaka' | 'fiscalYear' | 'card' | 'publishedAt' | 'closesAt' | 'signedAt' | 'plannedCompletion'
>;

const text = (v: FieldValue | undefined): string | null => (v?.type === 'text' ? v.text : v?.type === 'office' ? v.name : null);
const clean = (v: string | null | undefined): string | null => {
  const s = v?.trim();
  return s ? s : null;
};
const distinct = (values: unknown[]): string | null => {
  const seen = [...new Set(values.map((v) => publishedText(typeof v === 'number' ? String(v) : v)).filter((v): v is string => !!v))];
  return seen.length ? seen.join(', ') : null;
};

/** What the letter says about the work, from the fields the work page shows. */
export function letterFacts(work: LetterInput, lang: Lang): LetterFacts {
  const fields = new Map(publishedFields(work).flatMap((g) => g.fields.map((f) => [f.key, f.value] as const)));
  const office = text(fields.get('office'));
  const contractTaka = toNumber(work.contractTaka);
  const cardTaka = toNumber(work.card.valueTaka);
  const printed = work.records.map((r) => printedAmount(r)).find((v) => v !== null) ?? null;
  const value: LetterValue | null =
    contractTaka !== null && contractTaka > 0
      ? { kind: 'contract', taka: contractTaka }
      : cardTaka !== null && cardTaka > 0
        ? { kind: work.card.valueKind, taka: cardTaka }
        : printed
          ? { kind: 'contract', amount: printed.amount, currency: printed.currency }
          : null;
  // A signed contract names the tender it came from; that tender's dates, not those of an earlier
  // notice that was cancelled (C-520801 came from a re-tender whose notice was never collected).
  const contracts = work.records.filter((r) => r.kind === 'contract');
  const contractTender = distinct(contracts.map((r) => r.tenderId));
  const tenderId = contractTender ?? clean(text(fields.get('tenderId')));
  const contractNo = distinct(contracts.map((r) => r.detail.contract_no)) ?? clean(text(fields.get('contractNo')));
  const packageNo = clean(text(fields.get('packageNo')));
  const tender = contractTender ? work.records.find((r) => r.kind === 'tender' && r.tenderId && contractTender.split(', ').includes(String(r.tenderId))) : null;
  const dateOf: Record<LetterDateKey, string | null> = {
    published: contractTender ? (tender?.publishedAt ?? null) : work.publishedAt,
    closes: contractTender ? (tender?.closesAt ?? null) : work.closesAt,
    signed: work.signedAt,
    completion: work.plannedCompletion,
  };
  return {
    recordId: work.recordId,
    title: clean(work.titleEn ?? work.titleBn ?? work.card.title),
    office: office ? officeNameFor(office, lang) : null,
    officeAddress: clean(text(fields.get('officeAddress'))),
    post: clean(work.records.map((r) => r.officialDesignation).find((d) => clean(d)) ?? null),
    tenderId,
    contractNo,
    // e-GP often uses the package number as the contract number: said once
    packageNo: packageNo && !contractNo?.split(', ').includes(packageNo) ? packageNo : null,
    value,
    dates: LETTER_DATES.flatMap((key) => (dateOf[key] ? [{ key, date: dateOf[key]! }] : [])),
    hasContract: contracts.length > 0 || (contractTaka !== null && contractTaka > 0),
  };
}
