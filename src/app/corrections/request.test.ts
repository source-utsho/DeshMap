import { describe, expect, it } from 'vitest';
import { MESSAGE_MAX, parseRequest } from './request';

const base = { topic: 'place', role: 'resident', message: 'কাজটি আসলে পাশের ইউনিয়নে হচ্ছে।', lang: 'bn' };

describe('parseRequest', () => {
  it('accepts a plain request, with or without a record', () => {
    expect(parseRequest(base)).toEqual({ ok: true, request: { recordId: null, indicator: null, topic: 'place', role: 'resident', message: base.message, lang: 'bn' } });
    expect(parseRequest({ ...base, record: ' c-520801 ' })).toMatchObject({ ok: true, request: { recordId: 'C-520801' } });
  });

  it('reads a bare tender number as the tender', () => {
    expect(parseRequest({ ...base, record: '449328' })).toMatchObject({ ok: true, request: { recordId: 'T-449328' } });
    expect(parseRequest({ ...base, record: 'not an id' })).toEqual({ ok: false, error: 'record' });
  });

  it('keeps an indicator only when it is one, and files a reply to it under "indicator"', () => {
    expect(parseRequest({ ...base, topic: 'other', indicator: 'single_bidder' })).toMatchObject({ ok: true, request: { indicator: 'single_bidder', topic: 'indicator' } });
    expect(parseRequest({ ...base, indicator: 'made_up' })).toMatchObject({ ok: true, request: { indicator: null } });
  });

  it('asks for a message of a useful length', () => {
    expect(parseRequest({ ...base, message: '  ভুল  ' })).toEqual({ ok: false, error: 'message_short' });
    expect(parseRequest({ ...base, message: 'ক'.repeat(MESSAGE_MAX + 1) })).toEqual({ ok: false, error: 'message_long' });
    expect(parseRequest({ ...base, message: 'ক'.repeat(MESSAGE_MAX) })).toMatchObject({ ok: true });
  });

  it('refuses a topic, role or language it does not know', () => {
    expect(parseRequest({ ...base, topic: 'gossip' })).toEqual({ ok: false, error: 'invalid' });
    expect(parseRequest({ ...base, role: 'minister' })).toEqual({ ok: false, error: 'invalid' });
    expect(parseRequest({ ...base, lang: 'fr' })).toEqual({ ok: false, error: 'invalid' });
  });

  it('normalises the text it stores', () => {
    const r = parseRequest({ ...base, message: '  প্রথম লাইন\r\nদ্বিতীয় লাইন  ' });
    expect(r).toMatchObject({ ok: true, request: { message: 'প্রথম লাইন\nদ্বিতীয় লাইন' } });
  });
});
