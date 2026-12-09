// The whole API path against a local stand-in for the Anthropic API (no key, no cost): requests as
// sent, answers checked and stored, every call priced in app.ai_spend, the cap, refusals, retries,
// and a Message Batch from sending to collecting. Writes only to deshmap_test.

import Anthropic from '@anthropic-ai/sdk';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { testSql } from '../../src/test/db';
import { factSheetHash } from '../../src/lib/ai/facts';
import type { QueueItem } from '../../src/lib/ai/queue';
import { findAiText, spendSummary } from '../../src/lib/ai/store';
import { CANAL_ANSWER, CANAL_SHEET } from '../../src/lib/ai/test-fixtures';
import { CapReached, collectBatches, explainOne, MAX_TOKENS, submitBatch, type Context } from './api';

const db = testSql();
const ITEM: QueueItem = { recordId: 'T-1389645', sourceHash: factSheetHash(CANAL_SHEET), sheet: CANAL_SHEET, reason: 'tender_open' };

type Reply = { text?: string; stop_reason?: string };
const state = { replies: [] as Reply[], requests: [] as Record<string, unknown>[], batches: new Map<string, { requests: { custom_id: string; params: unknown }[] }>() };
let server: Server;
let base = '';

function message(reply: Reply) {
  return {
    id: `msg_${state.requests.length}`,
    type: 'message',
    role: 'assistant',
    model: 'claude-haiku-5-5',
    content: [
      { type: 'thinking', thinking: '', signature: 'sig' },
      ...(reply.text !== undefined ? [{ type: 'text', text: reply.text }] : []),
    ],
    stop_reason: reply.stop_reason ?? 'end_turn',
    stop_sequence: null,
    usage: { input_tokens: 800, output_tokens: 700, cache_read_input_tokens: 2300, cache_creation_input_tokens: 0 },
  };
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  let text = '';
  for await (const chunk of req) text += chunk;
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}

beforeAll(async () => {
  server = createServer(async (req, res) => {
    const send = (status: number, value: unknown, type = 'application/json') => {
      res.writeHead(status, { 'content-type': type });
      res.end(typeof value === 'string' ? value : JSON.stringify(value));
    };
    const url = req.url ?? '';
    if (req.method === 'POST' && url === '/v1/messages') {
      const b = await body(req);
      state.requests.push(b);
      return send(200, message(state.replies.shift() ?? { text: JSON.stringify(CANAL_ANSWER) }));
    }
    if (req.method === 'POST' && url === '/v1/messages/batches') {
      const b = (await body(req)) as { requests: { custom_id: string; params: unknown }[] };
      const id = `msgbatch_${state.batches.size + 1}`;
      state.batches.set(id, b);
      return send(200, { id, type: 'message_batch', processing_status: 'in_progress', request_counts: { processing: b.requests.length, succeeded: 0, errored: 0, canceled: 0, expired: 0 } });
    }
    const m = /^\/v1\/messages\/batches\/(msgbatch_\d+)(\/results)?$/.exec(url);
    if (req.method === 'GET' && m) {
      const batch = state.batches.get(m[1]);
      if (!batch) return send(404, { type: 'error', error: { type: 'not_found_error', message: 'no batch' } });
      if (m[2]) {
        const lines = batch.requests.map((r, i) =>
          JSON.stringify(
            i === 0
              ? { custom_id: r.custom_id, result: { type: 'succeeded', message: message({ text: JSON.stringify(CANAL_ANSWER) }) } }
              : { custom_id: r.custom_id, result: { type: 'expired' } },
          ),
        );
        return send(200, `${lines.join('\n')}\n`, 'application/binary');
      }
      return send(200, { id: m[1], type: 'message_batch', processing_status: 'ended', results_url: `${base}/v1/messages/batches/${m[1]}/results`, request_counts: { processing: 0, succeeded: 1, errored: 0, canceled: 0, expired: 1 } });
    }
    send(404, { type: 'error', error: { type: 'not_found_error', message: url } });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await db.end();
});

beforeEach(async () => {
  state.replies = [];
  state.requests = [];
  await db`delete from app.ai_text`;
  await db`delete from app.ai_spend`;
  await db`delete from app.ai_batch`;
});

function ctx(capUsd = 1): Context {
  return { client: new Anthropic({ apiKey: 'test-key', baseURL: base, maxRetries: 0 }), db, model: 'claude-haiku-5-5', capUsd };
}

describe('explainOne', () => {
  it('sends the cached prompt with the fact sheet, stores the checked answer, logs tokens and cost', async () => {
    const r = await explainOne(ctx(), ITEM);
    expect(r.outcome).toBe('accepted');
    const sent = state.requests[0] as { model: string; max_tokens: number; system: { text: string; cache_control: unknown }[]; messages: { content: string }[]; output_config: { effort: string; format: { type: string } } };
    expect(sent.model).toBe('claude-haiku-5-5');
    expect(sent.max_tokens).toBe(MAX_TOKENS);
    expect(sent.system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(sent.messages[0].content).toContain('"record_id":"T-1389645"');
    expect(sent.output_config).toMatchObject({ effort: 'low', format: { type: 'json_schema' } });

    const text = await findAiText(['T-1389645'], ITEM.sourceHash, db);
    expect(text).toMatchObject({ origin: 'api', model: 'claude-haiku-5-5', titleBn: CANAL_ANSWER.title_bn });
    const [spend] = await db`select input_tokens, output_tokens, cache_read_tokens, cost_usd::float as cost, outcome from app.ai_spend`;
    // 800 × $0.10 + 700 × $0.50 + 2,300 cached × $0.01, per million.
    expect(spend).toEqual({ input_tokens: 800, output_tokens: 700, cache_read_tokens: 2300, cost: 0.000453, outcome: 'accepted' });
  });

  it('retries a refused answer once, telling the model why, and logs both calls', async () => {
    const wrong = { ...CANAL_ANSWER, summary_bn: [CANAL_ANSWER.summary_bn[0].replace('১৬০', '৯৯৯'), ...CANAL_ANSWER.summary_bn.slice(1)] };
    state.replies = [{ text: JSON.stringify(wrong) }, { text: JSON.stringify(CANAL_ANSWER) }];
    const r = await explainOne(ctx(), ITEM);
    expect(r.outcome).toBe('accepted');
    expect((state.requests[1] as { messages: { content: string }[] }).messages[0].content).toContain('has numbers not in the fact sheet: 999');
    expect((await db`select outcome from app.ai_spend order by spend_id`).map((x) => x.outcome)).toEqual(['rejected', 'accepted']);
  });

  it('logs a refusal and stores nothing', async () => {
    state.replies = [{ stop_reason: 'refusal' }];
    const r = await explainOne(ctx(), ITEM);
    expect(r.outcome).toBe('refusal');
    expect(await findAiText(['T-1389645'], ITEM.sourceHash, db)).toBeNull();
    expect((await spendSummary(db)).calls).toBe(1);
  });

  it('stops before a call that could pass the all-time cap', async () => {
    await db`insert into app.ai_spend (model, input_tokens, output_tokens, cost_usd, outcome) values ('claude-haiku-5-5', 0, 0, 0.0099, 'accepted')`;
    await expect(explainOne(ctx(0.01), ITEM)).rejects.toBeInstanceOf(CapReached);
    expect(state.requests).toHaveLength(0);
  });
});

describe('Message Batches', () => {
  it('reserves the worst case, then collects: stores the answers, logs half-price costs and expired requests', async () => {
    const other: QueueItem = { ...ITEM, recordId: 'T-1389646' };
    const { batchId, estMaxUsd } = await submitBatch(ctx(), [ITEM, other]);
    expect(estMaxUsd).toBeGreaterThan(0);
    expect((await spendSummary(db)).reservedUsd).toBeCloseTo(estMaxUsd, 6);
    expect(state.batches.get(batchId)?.requests.map((r) => r.custom_id)).toEqual(['w0_T-1389645', 'w1_T-1389646']);

    const c = await collectBatches(ctx());
    expect(c).toEqual({ collected: 1, pending: 0, outcomes: { accepted: 1, error: 1 } });
    expect(await findAiText(['T-1389645'], ITEM.sourceHash, db)).not.toBeNull();
    const rows = await db`select record_id, batch_id, cost_usd::float as cost, outcome from app.ai_spend order by record_id`;
    expect(rows).toEqual([
      { record_id: 'T-1389645', batch_id: batchId, cost: 0.000227, outcome: 'accepted' },
      { record_id: 'T-1389646', batch_id: batchId, cost: 0, outcome: 'error' },
    ]);
    expect((await spendSummary(db)).reservedUsd).toBe(0);
  });

  it('will not send a batch whose worst case passes the cap', async () => {
    await expect(submitBatch(ctx(0.0001), [ITEM])).rejects.toBeInstanceOf(CapReached);
    expect(state.batches.size).toBe(1);
  });
});
