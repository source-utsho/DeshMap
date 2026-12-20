import { describe, expect, it } from 'vitest';
import { dhakaDay, QUEUE_ALERT_FROM_HOUR, queueAlertDue, queueAlertMessage } from './admin-alert';

// Dhaka is UTC+6 all year.
const at = (iso: string) => new Date(iso);

describe('dhakaDay', () => {
  it('is the calendar day in Dhaka, not in UTC', () => {
    expect(dhakaDay(at('2026-12-20T17:59:00Z'))).toBe('2026-12-20');
    expect(dhakaDay(at('2026-12-20T18:00:00Z'))).toBe('2026-12-21');
  });
});

describe('queueAlertDue', () => {
  it('waits for the morning in Dhaka', () => {
    expect(QUEUE_ALERT_FROM_HOUR).toBe(9);
    expect(queueAlertDue(at('2026-12-20T02:59:00Z'), null)).toBe(false); // 08:59 Dhaka
    expect(queueAlertDue(at('2026-12-20T03:00:00Z'), null)).toBe(true); // 09:00 Dhaka
  });

  it('is due once a Dhaka day', () => {
    expect(queueAlertDue(at('2026-12-20T10:00:00Z'), '2026-12-20')).toBe(false);
    expect(queueAlertDue(at('2026-12-20T10:00:00Z'), '2026-12-19')).toBe(true);
    // 00:30 on the 21st in Dhaka: a new day, but still night.
    expect(queueAlertDue(at('2026-12-20T18:30:00Z'), '2026-12-20')).toBe(false);
    expect(queueAlertDue(at('2026-12-21T03:00:00Z'), '2026-12-20')).toBe(true);
  });
});

describe('queueAlertMessage', () => {
  it('says how many wait, in both languages, and opens the queue', () => {
    const en = queueAlertMessage(3, 'en');
    expect(en).toMatchObject({ url: '/admin', tag: 'admin-queue', lang: 'en' });
    expect(en.title).toContain('3');
    expect(queueAlertMessage(1, 'en').title).not.toBe(en.title.replace('3', '1'));
    const bn = queueAlertMessage(3, 'bn');
    expect(bn.title).toContain('৩');
    expect(bn.body.length).toBeGreaterThan(0);
  });
});
