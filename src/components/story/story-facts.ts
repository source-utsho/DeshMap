// What a work's story shows, decided apart from how it is drawn (docs/DESIGN.md "Stories"). Pure,
// unit-tested (story-facts.test.ts). The money follows the work page's rules (src/app/w/[recordId]):
// the contract when there is one, compared with the estimate only where the two are comparable;
// an amount printed only in another currency is said as printed, never converted.

import { printedAmount } from '@/components/work/fields';
import { estimateComparable } from '@/components/work/story';
import type { WorkFull } from '@/lib/data/works';
import { estimateDifference, toNumber } from '@/lib/indicators';

export const STORY_PARTS = ['what', 'money', 'timeline', 'who', 'photos', 'where'] as const;
export type StoryPart = (typeof STORY_PARTS)[number];

/** The parts of a story in order; photos only when people's approved photos exist. */
export function storyParts(hasPhotos: boolean): StoryPart[] {
  return STORY_PARTS.filter((p) => p !== 'photos' || hasPhotos);
}

export interface StoryMoney {
  /** The contract's amount in taka, when signed. */
  contract: number | null;
  /** The estimate (or allocation) shown beside it. */
  estimate: number | null;
  /** With no contract: the work's own value and what it is. */
  value: number | null;
  valueKind: WorkFull['card']['valueKind'];
  /** An award printed only in another currency (World Bank, AIIB, IsDB, BPPA), as printed. */
  printed: { amount: number; currency: string } | null;
  /** An award whose amount is only in its letter (BPPA notices). */
  inLetter: boolean;
  /** Contract against estimate as a share (−0.1 = 10% below), only where comparable. */
  difference: number | null;
  /** How many contracts the amount adds up (more than one: said so). */
  contracts: number;
}

export function storyMoney(work: Pick<WorkFull, 'contractTaka' | 'estimateTaka' | 'records' | 'card' | 'counts'>): StoryMoney {
  const contract = toNumber(work.contractTaka);
  const estimate = toNumber(work.estimateTaka);
  const printed = work.records.map((r) => printedAmount(r)).find((v) => v !== null) ?? null;
  const inLetter = work.records.some((r) => r.kind === 'bppa_noa' && toNumber(r.detail.letter_value_as_read) !== null);
  const difference = contract !== null && estimateComparable(work) ? estimateDifference(estimate, contract) : null;
  return {
    contract,
    estimate: contract !== null ? estimate : null,
    value: contract === null ? toNumber(work.card.valueTaka) : null,
    valueKind: work.card.valueKind,
    printed: contract === null && toNumber(work.card.valueTaka) === null ? printed : null,
    inLetter: contract === null && toNumber(work.card.valueTaka) === null && printed === null && inLetter,
    difference,
    contracts: work.counts.contracts,
  };
}
