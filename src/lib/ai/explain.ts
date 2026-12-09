// What the work page's "what this means" slot needs: the work's current fact sheet and the text
// written for exactly those facts, if any (a text for facts that have since changed is not shown).
// Server only.

import 'server-only';
import { sheetFor } from './queue';
import { findAiText, type AiText } from './store';
import type { FactSheet } from './facts';

export interface Explanation {
  /** The work's address (its anchor record id). */
  recordId: string;
  sourceHash: string;
  sheet: FactSheet;
  text: AiText | null;
}

export async function explanationFor(recordId: string): Promise<Explanation | null> {
  const s = await sheetFor(recordId);
  if (!s) return null;
  const text = await findAiText(
    s.work.records.map((r) => r.recordId),
    s.sourceHash,
  );
  return { recordId: s.work.recordId, sourceHash: s.sourceHash, sheet: s.sheet, text };
}
