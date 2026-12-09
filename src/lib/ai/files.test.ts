import { describe, expect, it } from 'vitest';
import { AnswerLineSchema, parseJsonl, queueFileName } from './files';
import { CANAL_ANSWER } from './test-fixtures';

const LINE = { record_id: 'T-1389645', source_hash: '5db96df4329c7129d94432ddbcd094be', ...CANAL_ANSWER };

describe('AnswerLineSchema', () => {
  it('accepts an answer line, with or without the model', () => {
    expect(AnswerLineSchema.safeParse(LINE).success).toBe(true);
    expect(AnswerLineSchema.safeParse({ ...LINE, model: 'claude-opus-5-5' }).success).toBe(true);
  });
  it('refuses a line without its record and hash, or with fields of its own', () => {
    expect(AnswerLineSchema.safeParse({ ...LINE, source_hash: 'abc' }).success).toBe(false);
    expect(AnswerLineSchema.safeParse({ ...LINE, record_id: '1389645' }).success).toBe(false);
    expect(AnswerLineSchema.safeParse({ ...LINE, facts: {} }).success).toBe(false);
  });
});

describe('parseJsonl', () => {
  it('reads one value per line, skips blank lines and reports a bad line by its number', () => {
    expect(parseJsonl('{"a":1}\n\n{"b":2}\nnot json\n')).toEqual([
      { line: 1, value: { a: 1 } },
      { line: 3, value: { b: 2 } },
      { line: 4, error: expect.stringMatching(/^not valid JSON/) },
    ]);
  });
});

describe('queueFileName', () => {
  it('names files by the Dhaka clock, in order', () => {
    expect(queueFileName(new Date('2026-12-09T06:05:00Z'), 3)).toBe('ai-queue-20261209-1205-003.jsonl');
  });
});
