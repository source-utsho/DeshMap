// The AI worker (docs/AI.md "API path"). Runs only when ANTHROPIC_API_KEY is set and a cap is set
// in DESHMAP_AI_CAP_USD (all-time, summed from app.ai_spend). Each run: collects finished Message
// Batches, then explains up to --limit works from the queue (open tenders first, then works visitors
// opened) — as one batch when there are at least --batch-min of them, else one call at a time.
//
//   pnpm ai:worker                       # a normal run
//   pnpm ai:worker --dry-run --limit 500 # what the next 500 would cost; no call is made
//   pnpm ai:worker --collect-only        # only collect finished batches
//
// Options: --limit N (default 20) · --batch-min N (default 20; 0 never batches) · --model ID
// (default $DESHMAP_AI_MODEL, else claude-haiku-5-5). Exit codes: 0 done, 1 error, 3 cap reached,
// 4 not configured.

import Anthropic from '@anthropic-ai/sdk';
import { parseArgs } from 'node:util';
import { sql } from '../../src/lib/db/index.ts';
import { BATCH_DISCOUNT, DEFAULT_MODEL, priceOf, roughTokens } from '../../src/lib/ai/cost.ts';
import { loadGazetteer } from '../../src/lib/ai/gazetteer.ts';
import { SYSTEM_PROMPT, userMessage } from '../../src/lib/ai/prompt.ts';
import { buildQueue } from '../../src/lib/ai/queue.ts';
import { spendSummary } from '../../src/lib/ai/store.ts';
import { buildRequest, CapReached, collectBatches, EXPECTED_OUTPUT_TOKENS, expectedCallUsd, explainOne, submitBatch, type Context } from './api.ts';

const usd = (n: number) => `$${n.toFixed(n < 1 ? 4 : 2)}`;

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      'dry-run': { type: 'boolean', default: false },
      'collect-only': { type: 'boolean', default: false },
      limit: { type: 'string', default: '20' },
      'batch-min': { type: 'string', default: '20' },
      model: { type: 'string' },
    },
  });
  const limit = Number(values.limit);
  const batchMin = Number(values['batch-min']);
  if (!(limit > 0) || !(batchMin >= 0)) throw new Error('--limit must be positive and --batch-min not negative');
  const model = values.model ?? process.env.DESHMAP_AI_MODEL ?? DEFAULT_MODEL;
  priceOf(model); // refuses a model without a known price: the cap could not be kept
  const hasKey = !!process.env.ANTHROPIC_API_KEY;
  const capText = process.env.DESHMAP_AI_CAP_USD;
  const cap = capText === undefined || capText.trim() === '' ? NaN : Number(capText);

  if (values['dry-run']) return dryRun({ limit, batchMin, model, hasKey, cap });

  if (!hasKey) {
    console.log('ANTHROPIC_API_KEY is not set: the API path is off. Use the session path instead (docs/AI.md).');
    return 4;
  }
  if (!Number.isFinite(cap) || cap < 0) {
    console.log('DESHMAP_AI_CAP_USD is not set to an amount in USD: refusing to spend without a cap.');
    return 4;
  }

  const ctx: Context = { client: new Anthropic(), db: sql, model, capUsd: cap, gazetteer: await loadGazetteer(), log: (l) => console.log(l) };
  try {
    const c = await collectBatches(ctx);
    if (c.collected || c.pending) console.log(`batches: ${c.collected} collected (${Object.entries(c.outcomes).map(([k, v]) => `${k} ${v}`).join(', ') || 'no results'}), ${c.pending} still running`);
    if (values['collect-only']) return 0;
    if (c.pending > 0) {
      console.log('a batch is still running; not sending more until it is collected');
      return 0;
    }

    const queue = await buildQueue({ limit });
    console.log(`queue: ${queue.items.length} works (${queue.items.filter((i) => i.reason === 'tender_open').length} open tenders, ${queue.items.filter((i) => i.reason === 'request').length} visitor requests)`);
    if (queue.items.length === 0) return 0;

    if (batchMin > 0 && queue.items.length >= batchMin) {
      await submitBatch(ctx, queue.items);
    } else {
      const tally: Record<string, number> = {};
      for (const item of queue.items) {
        const r = await explainOne(ctx, item);
        tally[r.outcome] = (tally[r.outcome] ?? 0) + 1;
      }
      console.log(`done: ${Object.entries(tally).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    }
    const s = await spendSummary();
    console.log(`spent all time ${usd(s.spentUsd)} in ${s.calls} calls; reserved by open batches ${usd(s.reservedUsd)}; cap ${usd(cap)}`);
    return 0;
  } catch (err) {
    if (err instanceof CapReached) {
      console.log(err.message);
      return 3;
    }
    throw err;
  }
}

async function dryRun(o: { limit: number; batchMin: number; model: string; hasKey: boolean; cap: number }): Promise<number> {
  const queue = await buildQueue({ limit: o.limit });
  const n = queue.items.length;
  let inputTokens = 0;
  let counted = 'estimated from text length (no ANTHROPIC_API_KEY)';
  if (o.hasKey && n > 0) {
    // Token counting is free; a sample of up to 20 requests is counted exactly and scaled.
    const client = new Anthropic();
    const sample = queue.items.slice(0, 20);
    let sum = 0;
    for (const item of sample) {
      const req = buildRequest(item.sheet, o.model);
      const r = await client.messages.countTokens({ model: req.model, system: req.system, messages: req.messages, output_config: req.output_config });
      sum += r.input_tokens;
    }
    inputTokens = Math.round((sum / sample.length) * n);
    counted = `counted with the API on ${sample.length} of them`;
  } else {
    for (const item of queue.items) inputTokens += roughTokens(SYSTEM_PROMPT) + roughTokens(userMessage(item.sheet));
  }
  const perCall = n ? inputTokens / n : 0;
  const useBatch = o.batchMin > 0 && n >= o.batchMin;
  const one = expectedCallUsd(o.model, perCall, false);
  const total = n * (useBatch ? one * BATCH_DISCOUNT : one);
  const s = await spendSummary();
  console.log(`dry run, model ${o.model}: no call is made`);
  console.log(`queue: ${n} works (${queue.items.filter((i) => i.reason === 'tender_open').length} open tenders, ${queue.items.filter((i) => i.reason === 'request').length} visitor requests); ${queue.done} already have a text`);
  console.log(`input: ${inputTokens} tokens (${Math.round(perCall)} a call), ${counted}; output: about ${EXPECTED_OUTPUT_TOKENS} a call`);
  console.log(`cost: ${usd(one)} a call one by one, ${usd(one * BATCH_DISCOUNT)} in a batch; this run would ${useBatch ? 'send one batch' : 'call one by one'}: about ${usd(total)}`);
  console.log(`  (prompt caching of the shared instructions lowers the input part further; retries of refused answers add to it)`);
  console.log(
    `spent all time ${usd(s.spentUsd)} in ${s.calls} calls, reserved ${usd(s.reservedUsd)}; cap ${Number.isFinite(o.cap) ? `${usd(o.cap)}, left ${usd(Math.max(0, o.cap - s.spentUsd - s.reservedUsd))}` : 'not set (DESHMAP_AI_CAP_USD): a real run would refuse'}`,
  );
  if (!o.hasKey) console.log('ANTHROPIC_API_KEY is not set: a real run would not start.');
  return 0;
}

main()
  .then(async (code) => {
    await sql.end();
    process.exit(code);
  })
  .catch(async (err) => {
    console.error(err instanceof Error ? err.message : err);
    await sql.end({ timeout: 1 });
    process.exit(1);
  });
