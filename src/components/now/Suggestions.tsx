'use client';

// Pages to follow (SPEC A20–A22, card C6): the upazila and its district, the offices that buy the
// most works there, the firms holding the most contracts there and the largest works under way,
// each with the number from the record that is its reason. NowView places it: at the top when
// nothing is followed, after the second item otherwise. What the device already follows is left
// out; one tap follows a page and the next suggestion takes its slot. "See all" opens the whole
// answer grouped (SuggestAll). A row that scrolls on its own: the pane never scrolls sideways.

import { Building, Hammer, HardHat, MapPin } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { FollowButton } from '@/components/follow/FollowButton';
import { useI18n } from '@/components/providers/I18nProvider';
import { Skeleton } from '@/components/ui/Skeleton';
import { workHeadline } from '@/components/work/WorkCard';
import { useFollowState } from '@/lib/follow/client';
import { normaliseFollowId } from '@/lib/follow/types';
import { formatTaka } from '@/lib/format';
import { isPlaceTier } from '@/lib/i18n/glossary';
import type { Lang } from '@/lib/i18n/lang';
import { placeName } from '@/lib/i18n/place-name';
import type { MessageKey, MessageValues, Translator } from '@/lib/i18n';
import { pickRow, reasonOf, rowOrder, suggestionKey, type SuggestAnswer, type SuggestArea, type Suggestion } from '@/lib/now/suggest-pick';
import { SuggestAll } from './SuggestAll';

export interface SuggestionsProps {
  /** The map's place ("BD" for the country). */
  placeId: string;
}

const KIND_ICON = { place: MapPin, office: Building, firm: HardHat, work: Hammer } as const;

// Kept for the tab's life, by place: the first follow moves the row from the top to after the
// second item (NowView), which mounts it afresh; it must come back with the same answer and slots.
const answers = new Map<string, SuggestAnswer | null>();
const slots = new Map<string, string[]>();

/** The page a suggestion links to. */
export function suggestionHref(s: Suggestion): string {
  if (s.kind === 'place') return `/place/${s.id}`;
  if (s.kind === 'office') return `/office/${s.id}`;
  if (s.kind === 'firm') return `/firm/${s.id}`;
  return `/w/${s.id}`;
}

export function suggestionName(s: Suggestion, lang: Lang): string {
  if (s.kind === 'place') return isPlaceTier(s.tier) ? placeName({ tier: s.tier, nameBn: s.nameBn, nameEn: s.nameEn }, lang) : lang === 'bn' ? s.nameBn : s.nameEn;
  if (s.kind === 'work') return workHeadline(s, lang);
  return s.name;
}

export function suggestionWhy(s: Suggestion, area: SuggestArea, t: Translator, lang: Lang): string {
  const { key, values } = reasonOf(s, area);
  const shown: MessageValues = 'taka' in values ? { taka: formatTaka(values.taka, lang) } : values;
  // The key is built from the kind and the area; every one of them is in now.ts (bn and en).
  return (t as (k: MessageKey, v: MessageValues) => string)(key as MessageKey, shown);
}

/** The follow store's key of a suggestion, in the store's own spelling of the id. */
export function followedKey(s: Suggestion): string {
  return suggestionKey({ kind: s.kind, id: normaliseFollowId(s.kind, s.id) ?? s.id });
}

export function useFollowedKeys(): Set<string> {
  const state = useFollowState();
  return useMemo(() => new Set(state.items.map((i) => `${i.kind}:${i.id}`)), [state.items]);
}

export function Suggestions({ placeId }: SuggestionsProps) {
  const { t, lang } = useI18n();
  const [got, setGot] = useState<{ placeId: string; answer: SuggestAnswer | null } | null>(null);
  const [shown, setShown] = useState<{ placeId: string; keys: string[] }>(() => ({ placeId, keys: slots.get(placeId) ?? [] }));
  const [all, setAll] = useState(false);
  const followed = useFollowedKeys();

  useEffect(() => {
    if (answers.has(placeId)) return;
    const abort = new AbortController();
    fetch(`/api/now/suggest?${new URLSearchParams({ place: placeId }).toString()}`, { signal: abort.signal, headers: { accept: 'application/json' } })
      .then(async (res) => (res.ok ? ((await res.json()) as SuggestAnswer) : null))
      .then((answer) => {
        answers.set(placeId, answer);
        setGot({ placeId, answer });
      })
      .catch(() => {
        if (!abort.signal.aborted) setGot({ placeId, answer: null });
      });
    return () => abort.abort();
  }, [placeId]);

  const loaded = got?.placeId === placeId || answers.has(placeId);
  const answer = got?.placeId === placeId ? got.answer : (answers.get(placeId) ?? null);
  const byKey = useMemo(() => new Map(answer ? rowOrder(answer).map((s) => [followedKey(s), s] as const) : []), [answer]);
  const order = useMemo(() => [...byKey.keys()], [byKey]);
  const before = shown.placeId === placeId ? shown.keys : [];
  const row = pickRow(order, followed, before);
  // A followed card gives its slot to the next one: remembered, so the others stay where they are.
  if (answer && (shown.placeId !== placeId || row.join() !== before.join())) setShown({ placeId, keys: row });
  const rowKey = row.join();
  useEffect(() => {
    if (rowKey) slots.set(placeId, rowKey.split(','));
  }, [placeId, rowKey]);

  if (!loaded) {
    return (
      <div aria-hidden className="flex flex-col gap-2">
        <Skeleton className="h-6 w-40 rounded" />
        <div className="flex gap-3 overflow-hidden">
          <Skeleton className="h-40 w-60 flex-none rounded-card" />
          <Skeleton className="h-40 w-60 flex-none rounded-card" />
        </div>
      </div>
    );
  }
  if (!answer || row.length === 0) return null;

  return (
    <section aria-labelledby="suggest-heading" className="flex min-w-0 flex-col gap-1" data-testid="suggest-row">
      <div className="flex items-center justify-between gap-2">
        {/* Inside "You follow nothing yet" the box has this heading already. */}
        <h3 id="suggest-heading" className="text-card font-semibold text-fg [[data-testid=now-following-empty]_&]:hidden">
          {t('now.following.pages')}
        </h3>
        <button
          type="button"
          onClick={() => setAll(true)}
          className="pressable tap -mr-2 ml-auto inline-flex flex-none items-center rounded-full px-3 text-small font-medium text-accent"
          aria-haspopup="dialog"
          data-testid="suggest-all-open"
        >
          {t('now.suggest.all')}
        </button>
      </div>
      <ul className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {row.map((key) => {
          const s = byKey.get(key);
          return s ? (
            <li key={key} className="flex w-60 flex-none snap-start">
              <SuggestCard suggestion={s} area={answer.area} t={t} lang={lang} />
            </li>
          ) : null;
        })}
      </ul>
      {all && <SuggestAll answer={answer} onClose={() => setAll(false)} />}
    </section>
  );
}

function SuggestCard({ suggestion: s, area, t, lang }: { suggestion: Suggestion; area: SuggestArea; t: Translator; lang: Lang }) {
  const Icon = KIND_ICON[s.kind];
  return (
    <article className="relative flex w-full flex-col rounded-card border border-line bg-surface p-3" data-testid="suggest-card" data-key={followedKey(s)}>
      <p className="flex items-center gap-1.5 text-caption text-muted">
        <Icon aria-hidden className="size-4 flex-none" />
        {t(`now.suggest.kind.${s.kind}`)}
      </p>
      <p className="mt-1 text-small font-semibold text-fg">
        <Link href={suggestionHref(s)} className="clamp-2 break-words text-fg no-underline after:absolute after:inset-0 after:content-['']">
          {suggestionName(s, lang)}
        </Link>
      </p>
      <p className="num mt-1 text-caption text-muted" data-testid="suggest-why">
        {suggestionWhy(s, area, t, lang)}
      </p>
      {/* Above the card's link box, so a tap on it follows instead of opening the page. */}
      <div className="relative z-[1] mt-auto pt-2">
        <FollowButton kind={s.kind} id={s.id} className="min-h-11 w-full px-4 text-small" />
      </div>
    </article>
  );
}
