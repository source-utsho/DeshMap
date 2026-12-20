// The moderators' daily queue alert (docs/SPEC.md §8, worker job queue-alert): once a Dhaka day,
// from the morning on, when /admin has items waiting, one push message to each browser a moderator
// switched it on in. Nothing is sent on a day the queue is empty; a day missed (the worker down, or
// the queue empty until late) is not made up. Pure, so the timing and the words are tested here.

import { dhakaParts } from '../format';
import type { Lang } from '../i18n/lang';
import { t } from '../i18n/messages';
import type { PushMessage } from './digest';

/** Not before this hour in Dhaka: the alert is for the working day, not the night. */
export const QUEUE_ALERT_FROM_HOUR = 9;

/** The Dhaka calendar day of a moment, "YYYY-MM-DD": the unit of "once a day". */
export function dhakaDay(now: Date): string {
  const p = dhakaParts(now)!;
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/**
 * Whether to look at the queue now: past the hour, and not already sent today. The queue is counted
 * only then (a run that finds it empty does not use up the day: items may arrive by the afternoon).
 */
export function queueAlertDue(now: Date, lastSentDay: string | null): boolean {
  const p = dhakaParts(now)!;
  return p.hour >= QUEUE_ALERT_FROM_HOUR && lastSentDay !== dhakaDay(now);
}

/** The message: how many items wait; a tap opens the queue. One tag, so a newer one replaces yesterday's. */
export function queueAlertMessage(waiting: number, lang: Lang): PushMessage {
  return {
    title: t(lang, 'admin.alert.push.title', { n: waiting }),
    body: t(lang, 'admin.alert.push.body'),
    url: '/admin',
    tag: 'admin-queue',
    lang,
  };
}
