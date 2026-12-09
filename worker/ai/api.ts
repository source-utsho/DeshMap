// The API path (docs/SPEC.md §13, docs/AI.md "API path"): explains queued works with the Anthropic
// API, one call at a time or as a Message Batch, logs every call's tokens and cost in app.ai_spend,
// checks every answer, and never lets the all-time spend pass the cap. The client is passed in, so
// tests run the whole path against a local stand-in for the API (api.int.test.ts).

import Anthropic from '@anthropic-ai/sdk';
import type { Sql } from '../../src/lib/db/index.ts';
import { costUsd, priceOf, roughTokens } from '../../src/lib/ai/cost.ts';
import type { FactSheet } from '../../src/lib/ai/facts.ts';
import { ANSWER_JSON_SCHEMA, PROMPT_VERSION, SYSTEM_PROMPT, userMessage } from '../../src/lib/ai/prompt.ts';
import type { QueueItem } from '../../src/lib/ai/queue.ts';
import {
  closeBatch,
  openBatches,
  recordSpend,
  removeRequests,
  saveAiText,
  saveBatch,
  spendSummary,
  type BatchItem,
  type SpendOutcome,
} from '../../src/lib/ai/store.ts';
import { describeProblems, validateAnswer, type Answer, type Gazetteer } from '../../src/lib/ai/validate.ts';

/** Room for adaptive thinking plus the answer (about 600 tokens of Bangla and English). */
export const MAX_TOKENS = 4000;
/** The output an answer takes, measured on the session answers (docs/AI.md "Cost"); for estimates. */
export const EXPECTED_OUTPUT_TOKENS = 900;

export interface Context {
  client: Anthropic;
  db: Sql;
  model: string;
  /** All-time cap in USD (DESHMAP_AI_CAP_USD). */
  capUsd: number;
  gazetteer?: Gazetteer;
  log?: (line: string) => void;
}

export class CapReached extends Error {
  constructor(
    readonly spentUsd: number,
    readonly capUsd: number,
    readonly neededUsd: number,
  ) {
    super(`spend cap reached: spent and reserved $${spentUsd.toFixed(4)} of $${capUsd.toFixed(2)}; the next step may cost up to $${neededUsd.toFixed(4)}`);
  }
}

/** The request for one work: the shared system prompt (cached), the fact sheet, JSON output. */
export function buildRequest(sheet: FactSheet, model: string, retryNote?: string): Anthropic.MessageCreateParamsNonStreaming {
  const text = retryNote ? `${userMessage(sheet)}\n\n${retryNote}` : userMessage(sheet);
  return {
    model,
    max_tokens: MAX_TOKENS,
    system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: text }],
    // A short, well-specified writing task: low effort keeps thinking (and cost) small; the
    // validators, not the effort level, are what keep the text honest.
    output_config: { effort: 'low', format: { type: 'json_schema', schema: ANSWER_JSON_SCHEMA as unknown as Record<string, unknown> } },
  };
}

/** The most a request can cost: its prompt as if nothing were cached, plus a full max_tokens of output. */
export function worstCaseUsd(sheet: FactSheet, model: string, batch: boolean): number {
  const input = Math.ceil((roughTokens(SYSTEM_PROMPT) + roughTokens(userMessage(sheet))) * 1.25);
  return costUsd(model, { input, output: MAX_TOKENS, cacheWrite: 0 }, { batch });
}

export async function assertUnderCap(ctx: Context, neededUsd: number): Promise<void> {
  const s = await spendSummary(ctx.db);
  if (s.spentUsd + s.reservedUsd + neededUsd > ctx.capUsd) throw new CapReached(s.spentUsd + s.reservedUsd, ctx.capUsd, neededUsd);
}

type Read = { kind: 'answer'; answer: unknown } | { kind: 'refusal' | 'max_tokens' | 'empty'; detail: string };

/** The JSON answer in a message, or why there is none. Content is read by block type: thinking comes first. */
export function readMessage(message: Anthropic.Message): Read {
  if (message.stop_reason === 'refusal') return { kind: 'refusal', detail: JSON.stringify(message.stop_details ?? null) };
  if (message.stop_reason === 'max_tokens') return { kind: 'max_tokens', detail: 'ran out of tokens before finishing' };
  const text = message.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('');
  if (!text.trim()) return { kind: 'empty', detail: 'no text in the answer' };
  try {
    return { kind: 'answer', answer: JSON.parse(text) };
  } catch {
    return { kind: 'empty', detail: `not JSON: ${text.slice(0, 200)}` };
  }
}

function usageOf(u: Anthropic.Usage) {
  return {
    input: u.input_tokens,
    output: u.output_tokens,
    cacheRead: u.cache_read_input_tokens ?? 0,
    cacheWrite: u.cache_creation_input_tokens ?? 0,
  };
}

export type Outcome = { outcome: 'accepted'; answer: Answer } | { outcome: Exclude<SpendOutcome, 'accepted'>; detail: string };

/** Logs the call, checks the answer, stores it when it passes. */
async function settle(ctx: Context, item: { recordId: string; sourceHash: string; sheet: FactSheet }, message: Anthropic.Message, batchId: string | null): Promise<Outcome> {
  const usage = usageOf(message.usage);
  const cost = costUsd(ctx.model, usage, { batch: batchId !== null });
  const read = readMessage(message);
  let result: Outcome;
  if (read.kind !== 'answer') {
    result = { outcome: read.kind === 'empty' ? 'error' : read.kind, detail: read.detail };
  } else {
    const check = validateAnswer(read.answer, item.sheet, { gazetteer: ctx.gazetteer });
    result = check.ok ? { outcome: 'accepted', answer: check.answer } : { outcome: 'rejected', detail: describeProblems(check.problems) };
  }
  await recordSpend(
    {
      model: message.model || ctx.model,
      recordId: item.recordId,
      sourceHash: item.sourceHash,
      batchId,
      inputTokens: usage.input,
      outputTokens: usage.output,
      cacheReadTokens: usage.cacheRead,
      cacheWriteTokens: usage.cacheWrite,
      costUsd: cost,
      outcome: result.outcome,
      detail: result.outcome === 'accepted' ? null : result.detail,
    },
    ctx.db,
  );
  if (result.outcome === 'accepted') {
    await saveAiText(
      { recordId: item.recordId, sourceHash: item.sourceHash, answer: result.answer, model: ctx.model, origin: 'api', promptVersion: PROMPT_VERSION },
      {},
      ctx.db,
    );
    await removeRequests([item.recordId], ctx.db);
  }
  ctx.log?.(`${item.recordId}: ${result.outcome} ($${cost.toFixed(6)}, ${usage.input}+${usage.cacheRead + usage.cacheWrite} in, ${usage.output} out)${result.outcome === 'accepted' ? '' : `\n    ${result.detail.split('\n').join('\n    ')}`}`);
  return result;
}

/**
 * One work, one call (and one retry when the answer is refused by the checks, telling the model
 * what was wrong). Throws CapReached before any call that could pass the cap.
 */
export async function explainOne(ctx: Context, item: QueueItem): Promise<Outcome> {
  let note: string | undefined;
  let last: Outcome | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    await assertUnderCap(ctx, worstCaseUsd(item.sheet, ctx.model, false));
    const message = await ctx.client.messages.create(buildRequest(item.sheet, ctx.model, note));
    last = await settle(ctx, item, message, null);
    if (last.outcome !== 'rejected') return last;
    note = `An earlier answer to this fact sheet was refused by DeshMap's checks:\n${last.detail}\nWrite the answer again, following every rule.`;
  }
  return last!;
}

/** Sends the items as one Message Batch (half price). Returns the batch id. */
export async function submitBatch(ctx: Context, items: QueueItem[]): Promise<{ batchId: string; estMaxUsd: number }> {
  const estMaxUsd = items.reduce((sum, i) => sum + worstCaseUsd(i.sheet, ctx.model, true), 0);
  await assertUnderCap(ctx, estMaxUsd);
  const batchItems: BatchItem[] = items.map((item, i) => ({ customId: `w${i}_${item.recordId}`, recordId: item.recordId, sourceHash: item.sourceHash, sheet: item.sheet }));
  const batch = await ctx.client.messages.batches.create({
    requests: batchItems.map((b) => ({ custom_id: b.customId, params: buildRequest(b.sheet as FactSheet, ctx.model) })),
  });
  await saveBatch({ batchId: batch.id, model: ctx.model, estMaxUsd, items: batchItems }, ctx.db);
  ctx.log?.(`batch ${batch.id}: ${items.length} requests sent; reserved up to $${estMaxUsd.toFixed(4)} until it is collected`);
  return { batchId: batch.id, estMaxUsd };
}

/** Collects every finished batch: logs, checks and stores each answer. Unfinished batches are left for the next run. */
export async function collectBatches(ctx: Context): Promise<{ collected: number; pending: number; outcomes: Record<string, number> }> {
  const outcomes: Record<string, number> = {};
  let collected = 0;
  let pending = 0;
  for (const open of await openBatches(ctx.db)) {
    const batch = await ctx.client.messages.batches.retrieve(open.batchId);
    if (batch.processing_status !== 'ended') {
      pending++;
      ctx.log?.(`batch ${open.batchId}: ${batch.processing_status} (${batch.request_counts.processing} still processing)`);
      continue;
    }
    const byId = new Map(open.items.map((i) => [i.customId, i]));
    const bctx = { ...ctx, model: open.model };
    for await (const result of await ctx.client.messages.batches.results(open.batchId)) {
      const item = byId.get(result.custom_id);
      if (!item) continue;
      const sheetItem = { recordId: item.recordId, sourceHash: item.sourceHash, sheet: item.sheet as FactSheet };
      if (result.result.type === 'succeeded') {
        const r = await settle(bctx, sheetItem, result.result.message, open.batchId);
        outcomes[r.outcome] = (outcomes[r.outcome] ?? 0) + 1;
      } else {
        // Errored, expired and canceled requests are not billed.
        await recordSpend(
          { model: open.model, recordId: item.recordId, sourceHash: item.sourceHash, batchId: open.batchId, inputTokens: 0, outputTokens: 0, costUsd: 0, outcome: 'error', detail: result.result.type },
          ctx.db,
        );
        outcomes.error = (outcomes.error ?? 0) + 1;
      }
    }
    await closeBatch(open.batchId, 'ended', ctx.db);
    collected++;
  }
  return { collected, pending, outcomes };
}

/** Price per call for the dry run, at the expected size. */
export function expectedCallUsd(model: string, inputTokens: number, batch: boolean): number {
  priceOf(model);
  return costUsd(model, { input: inputTokens, output: EXPECTED_OUTPUT_TOKENS }, { batch });
}
