// Answers to an open report (docs/SPEC.md §8, migration 145): anyone may say "this is work X" about
// an approved open report by choosing a work, from the works on its road, the works of its area,
// or a search. Each answer is moderated like every other contribution. Approved, the report page
// shows it and the work's page lists the report's photos as from citizens. Nothing official
// changes, and answers that name different works are all shown side by side: none is taken as the
// truth, and the order (first answered first) ranks nothing. Pure, so safe in the browser.

import type { WorkCardData } from '../data/types';
import type { StageKey } from '../i18n/glossary';

/** Works offered from each source (its road, its area) before the person searches. */
export const ANSWER_CHOICES_MAX = 12;

/** One approved answer as the report page reads it: the work it names (by its address) and when it was approved. */
export interface ApprovedAnswer {
  /** The work's address (anchor record id): two records of one work are one work. */
  workKey: string;
  /** The record the answer named (one of the work's records). */
  recordId: string;
  approvedAt: string;
}

export interface AnswerGroup {
  workKey: string;
  /** How many approved answers name this work: different devices (one answer each per report, migration 145). */
  count: number;
  firstAt: string;
  /** The record of the first answer, to look the work up by. */
  recordId: string;
}

/**
 * Approved answers by the work they name, the work first answered first. The count is said
 * plainly ("2 citizens say…") but never turns into a winner: every group is shown.
 */
export function groupAnswers(answers: readonly ApprovedAnswer[]): AnswerGroup[] {
  const byWork = new Map<string, AnswerGroup>();
  for (const a of answers) {
    const g = byWork.get(a.workKey);
    if (!g) byWork.set(a.workKey, { workKey: a.workKey, count: 1, firstAt: a.approvedAt, recordId: a.recordId });
    else {
      g.count += 1;
      if (a.approvedAt < g.firstAt) Object.assign(g, { firstAt: a.approvedAt, recordId: a.recordId });
    }
  }
  return [...byWork.values()].sort((a, b) => (a.firstAt < b.firstAt ? -1 : a.firstAt > b.firstAt ? 1 : a.workKey < b.workKey ? -1 : a.workKey > b.workKey ? 1 : 0));
}

/**
 * What the report page offers a viewer: the chooser ('open'); a note that their answer is waiting
 * ('waiting') or was published ('answered': one answer per device and report, migration 145); or
 * nothing ('none': the report is not approved, or none of its photos is up, so there is nothing
 * anybody could recognise).
 */
export function answerOffer(input: { reportStatus: string; photosUp: number; own: 'pending' | 'approved' | null }): 'open' | 'waiting' | 'answered' | 'none' {
  if (input.reportStatus !== 'approved' || input.photosUp === 0) return 'none';
  return input.own === 'pending' ? 'waiting' : input.own === 'approved' ? 'answered' : 'open';
}

/** The works of several sources as one list: each work once, in the order first met, at most `max`. */
export function mergeChoices<T extends { recordId: string }>(lists: readonly (readonly T[])[], max = ANSWER_CHOICES_MAX): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const list of lists) {
    for (const item of list) {
      if (out.length >= max) return out;
      if (seen.has(item.recordId)) continue;
      seen.add(item.recordId);
      out.push(item);
    }
  }
  return out;
}

/** A work as the chooser lists it: only what tells works apart (headline, stage, the stage's date). */
export interface AnswerChoice {
  recordId: string;
  headlineBn: string | null;
  headlineEn: string | null;
  title: string | null;
  stage: StageKey;
  date: string | null;
}

/** A work card (the road and area lists, the search) cut down to what the chooser sends to the phone. */
export function toAnswerChoice(work: Pick<WorkCardData, 'recordId' | 'headlineBn' | 'headlineEn' | 'title' | 'stage' | 'keyDate'>): AnswerChoice {
  return { recordId: work.recordId, headlineBn: work.headlineBn, headlineEn: work.headlineEn, title: work.title, stage: work.stage, date: work.keyDate };
}
