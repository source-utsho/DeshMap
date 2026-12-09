// What an API call costs, from its token counts (Anthropic list prices, USD per million tokens,
// as published on 9 Dec 2026). The worker logs every call's cost in app.ai_spend and stops at the
// all-time cap (DESHMAP_AI_CAP_USD); estimates for a dry run use the same table.

/** The cheapest current model that writes good Bangla under the validators (docs/AI.md "Model"). */
export const DEFAULT_MODEL = 'claude-haiku-5-5';

export interface Price {
  input: number;
  output: number;
  /** Cache reads cost 0.1× input; 5-minute cache writes 1.25×. */
  cacheRead: number;
  cacheWrite: number;
  /** Claude Haiku 5.5 bills a prompt over 100K tokens at a higher rate card. */
  longPrompt?: { over: number; input: number; output: number };
}

const per = (input: number, output: number, longPrompt?: Price['longPrompt']): Price => ({
  input,
  output,
  cacheRead: input * 0.1,
  cacheWrite: input * 1.25,
  ...(longPrompt ? { longPrompt } : {}),
});

export const PRICES: Record<string, Price> = {
  'claude-haiku-5-5': per(0.1, 0.5, { over: 100_000, input: 0.5, output: 2.5 }),
  'claude-sonnet-5-5': per(2, 10),
  'claude-opus-5-5': per(4, 20),
};

/** Message Batches are billed at half price. */
export const BATCH_DISCOUNT = 0.5;

export interface TokenUsage {
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
}

export function priceOf(model: string): Price {
  const price = PRICES[model];
  if (!price) throw new Error(`No price known for model ${model}; add it to src/lib/ai/cost.ts before using it`);
  return price;
}

/** The cost of one call in USD, rounded up to the micro-dollar the ledger keeps. */
export function costUsd(model: string, usage: TokenUsage, options: { batch?: boolean } = {}): number {
  const price = priceOf(model);
  const prompt = usage.input + (usage.cacheRead ?? 0) + (usage.cacheWrite ?? 0);
  const long = price.longPrompt && prompt > price.longPrompt.over ? price.longPrompt : null;
  const input = long ? long.input : price.input;
  const output = long ? long.output : price.output;
  const cacheRead = long ? long.input * 0.1 : price.cacheRead;
  const cacheWrite = long ? long.input * 1.25 : price.cacheWrite;
  const dollars =
    (usage.input * input + usage.output * output + (usage.cacheRead ?? 0) * cacheRead + (usage.cacheWrite ?? 0) * cacheWrite) / 1_000_000;
  // Nano-dollars first, so float noise (0.1 × 0.1 = 0.010000000000000002) never rounds a cost up.
  const nano = Math.round(dollars * (options.batch ? BATCH_DISCOUNT : 1) * 1e9);
  return Math.ceil(nano / 1e3) / 1e6;
}

/**
 * A rough token count for when the API cannot be asked (a dry run without a key). Calibrated
 * loosely on the current tokenizer: English about 4 characters a token, Bangla script far denser
 * in tokens (about 1.3 characters a token). The dry run says which count it used.
 */
export function roughTokens(text: string): number {
  const bangla = text.match(/[ঀ-৿]/gu)?.length ?? 0;
  const other = text.length - bangla;
  return Math.ceil(bangla / 1.3 + other / 3.6);
}
