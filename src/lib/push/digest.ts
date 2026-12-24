// The words of an alert (docs/SPEC.md §9): one digest per followed item, in the language the
// device subscribed in. Pure, so every wording is tested (digest.test.ts). The service worker
// (public/sw.js) shows exactly this.

import { formatDate } from '../format';
import { isStageKey, placeName, stageLabel, type AnyPlaceTier, type Lang } from '../i18n';
import { t } from '../i18n/messages';
import type { FollowKind } from '../follow/types';

export type AlertEventKind = 'new_tender' | 'stage_change' | 'new_contract';

export interface AlertEvent {
  event: AlertEventKind;
  itemId: string;
  detail: {
    headlineBn?: string | null;
    headlineEn?: string | null;
    closesAt?: string | null;
    signedAt?: string | null;
    valueTaka?: string | null;
    from?: string | null;
    to?: string | null;
    /** The work's public record id at the time of the change. */
    recordId?: string | null;
  };
}

/** The followed item as the digest names it. */
export interface DigestTarget {
  kind: FollowKind;
  targetId: string;
  /** A place: its tier and names. A firm: its name (both). A work: its headline. */
  tier?: AnyPlaceTier;
  nameBn: string;
  nameEn: string;
  /** Where a tap on the notification goes (a path on the site). */
  path: string;
}

/** What the service worker shows (public/sw.js "push"). Kept well under the 4 KB push payload limit. */
export interface PushMessage {
  title: string;
  body: string;
  /** Same-origin path to open on a tap. */
  url: string;
  /** One notification per followed item: a newer digest replaces an older one in the tray. */
  tag: string;
  lang: Lang;
}

const MAX_TITLE = 120;
const MAX_BODY = 300;

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

function headline(detail: AlertEvent['detail'], lang: Lang): string {
  return (lang === 'bn' ? detail.headlineBn || detail.headlineEn : detail.headlineEn || detail.headlineBn) || '';
}

function stageWord(stage: string | null | undefined, lang: Lang): string | null {
  return isStageKey(stage) ? stageLabel(stage, lang) : null;
}

/**
 * One notification for these events of one followed item (events oldest first). Null when nothing
 * in them is worth telling (an unknown kind of event, a stage that ended where it began).
 */
export function buildDigest(target: DigestTarget, all: readonly AlertEvent[], lang: Lang): PushMessage | null {
  // Offices can be followed (network step 1) but have no alerts until a later step.
  if (target.kind === 'office') return null;
  const name = lang === 'bn' ? target.nameBn || target.nameEn : target.nameEn || target.nameBn;
  // A tender or contract is counted once, however many events named it (a stage may change often).
  const counted = new Set<string>();
  const events = all.filter((e) => {
    if (e.event === 'stage_change') return true;
    const key = `${e.event}:${e.itemId}`;
    if (counted.has(key)) return false;
    counted.add(key);
    return true;
  });
  const base = { url: target.path, tag: `${target.kind}:${target.targetId}`, lang };

  if (target.kind === 'place') {
    const tenders = events.filter((e) => e.event === 'new_tender');
    if (tenders.length === 0) return null;
    const placeIn = target.tier ? placeName({ tier: target.tier, nameBn: target.nameBn, nameEn: target.nameEn }, lang, 'in') : name;
    const newest = tenders[tenders.length - 1];
    const lines = [newest.detail.closesAt ? t(lang, 'follow.push.tender.closes', { headline: headline(newest.detail, lang), date: formatDate(newest.detail.closesAt, lang) }) : headline(newest.detail, lang)];
    if (tenders.length > 1) lines.push(t(lang, 'follow.push.more', { n: tenders.length - 1 }));
    return { ...base, title: clip(t(lang, 'follow.push.tenders.title', { place: placeIn, n: tenders.length }), MAX_TITLE), body: clip(lines.filter(Boolean).join('\n'), MAX_BODY) };
  }

  if (target.kind === 'firm') {
    const contracts = events.filter((e) => e.event === 'new_contract');
    if (contracts.length === 0) return null;
    const newest = contracts[contracts.length - 1];
    const lines = [headline(newest.detail, lang)];
    if (contracts.length > 1) lines.push(t(lang, 'follow.push.more', { n: contracts.length - 1 }));
    return { ...base, title: clip(t(lang, 'follow.push.contracts.title', { firm: name, n: contracts.length }), MAX_TITLE), body: clip(lines.filter(Boolean).join('\n'), MAX_BODY) };
  }

  // A work: where it stands now against where it stood at the last digest.
  const changes = events.filter((e) => e.event === 'stage_change');
  if (changes.length === 0) return null;
  const from = changes[0].detail.from;
  const to = changes[changes.length - 1].detail.to;
  if (!to || from === to) return null;
  const toWord = stageWord(to, lang);
  if (!toWord) return null;
  const fromWord = stageWord(from, lang);
  const latest = changes[changes.length - 1].detail;
  return {
    ...base,
    url: latest.recordId ? `/w/${encodeURIComponent(latest.recordId)}` : target.path,
    title: clip(headline(latest, lang) || name, MAX_TITLE),
    body: clip(fromWord ? t(lang, 'follow.push.stage.body', { to: toWord, from: fromWord }) : t(lang, 'follow.push.stage.bodyNow', { to: toWord }), MAX_BODY),
  };
}

/** The test notification a person can send themselves from /following. */
export function testMessage(lang: Lang): PushMessage {
  return { title: t(lang, 'follow.push.test.title'), body: t(lang, 'follow.push.test.body'), url: '/following', tag: 'test', lang };
}
