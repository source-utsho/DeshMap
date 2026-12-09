// Sizes of the AI text work, for the estimates in docs/AI.md and worker/ai/api.ts: the prompt, the
// fact sheets of a queue file and the answers of an answer file, in characters and rough tokens.
//
//   pnpm exec tsx scripts/ai-measure.ts <queue.jsonl> [answers.jsonl]

import { readFileSync } from 'node:fs';
import { roughTokens } from '../src/lib/ai/cost.ts';
import type { FactSheet } from '../src/lib/ai/facts.ts';
import { parseJsonl } from '../src/lib/ai/files.ts';
import { SYSTEM_PROMPT, userMessage } from '../src/lib/ai/prompt.ts';

const [queueFile, answersFile] = process.argv.slice(2);
if (!queueFile) {
  console.error('usage: tsx scripts/ai-measure.ts <queue.jsonl> [answers.jsonl]');
  process.exit(1);
}
const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);

console.log(`system prompt: ${SYSTEM_PROMPT.length} characters, about ${roughTokens(SYSTEM_PROMPT)} tokens`);
const sheets = parseJsonl(readFileSync(queueFile, 'utf8')).map((l) => (l.value as { facts: FactSheet }).facts);
const users = sheets.map((s) => userMessage(s));
console.log(`fact sheets: ${sheets.length}, ${avg(users.map((u) => u.length))} characters, about ${avg(users.map(roughTokens))} tokens each`);
if (answersFile) {
  const answers = parseJsonl(readFileSync(answersFile, 'utf8')).map((l) => {
    const v = l.value as Record<string, unknown>;
    // What the model would write: the answer without the line's bookkeeping.
    return JSON.stringify({ title_bn: v.title_bn, title_en: v.title_en, summary_bn: v.summary_bn, summary_en: v.summary_en });
  });
  console.log(`answers: ${answers.length}, ${avg(answers.map((a) => a.length))} characters, about ${avg(answers.map(roughTokens))} tokens each`);
}
