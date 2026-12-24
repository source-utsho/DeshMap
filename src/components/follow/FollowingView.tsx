'use client';

// /following (docs/SPEC.md §9): the places, works, firms and offices this device follows, and what is new
// in each since the last visit. The list is the device's; the server only answers "what is there
// now" (POST /api/follow/updates) and keeps nothing of it. The last answer is kept on the device,
// so offline the page still shows it, saying from when.

import { Bell, Building2, HardHat, Landmark, MapPin } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { buttonClass, Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { useOffline } from '@/components/ui/OfflineBanner';
import { useToast } from '@/components/ui/Toast';
import type { UpdatesResponse } from '@/lib/follow/api';
import { flushFollows, serverFollows, unfollowItem, useFollowState, useHydrated } from '@/lib/follow/client';
import { readFollowState, updateFollowState } from '@/lib/follow/device';
import { reconcile, startSync } from '@/lib/follow/state';
import { followKey, type FollowKind } from '@/lib/follow/types';
import { newsCount, ordered, updatesRequest, visit, type DisplayItem } from '@/lib/follow/view';
import { formatAgo, formatNumber } from '@/lib/format';
import { AlertsCard } from './AlertsCard';
import { FollowedFirm, FollowedMissing, FollowedOffice, FollowedPlace, FollowedSkeleton, FollowedWork } from './FollowedItems';
import { InstallCard } from './InstallCard';

const CACHE_KEY = 'dm-follow-view-v1';

interface Shown {
  /** When the server answered (ISO). */
  at: string;
  items: DisplayItem[];
}

function readCache(): Shown | null {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    const data = raw ? (JSON.parse(raw) as Shown) : null;
    return data && typeof data.at === 'string' && Array.isArray(data.items) ? data : null;
  } catch {
    return null;
  }
}

function writeCache(shown: Shown): void {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(shown));
  } catch {
    // Full: the page still works, only not offline.
  }
}

/**
 * What is new now, from the server; the device remembers this visit (what it saw of each item).
 * Null when there is nothing to ask about. Rejects when the server cannot be reached.
 */
async function fetchUpdates(): Promise<Shown | null> {
  const s = readFollowState();
  if (s.items.length === 0) return null;
  const response = await fetch('/api/follow/updates', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ items: updatesRequest(s, new Date()) }),
  });
  if (!response.ok) throw new Error(`updates ${response.status}`);
  const answer = (await response.json()) as UpdatesResponse;
  const now = new Date();
  const result = visit(readFollowState(), answer, now);
  updateFollowState((current) => {
    const keys = new Set(current.items.map((i) => followKey(i.kind, i.id)));
    const seen = Object.fromEntries(Object.entries(result.seen).filter(([key]) => keys.has(key)));
    return { ...current, seen, lastVisit: now.toISOString() };
  });
  const next = { at: answer.at, items: result.items };
  writeCache(next);
  return next;
}

type Status = 'loading' | 'ok' | 'error';

const SECTIONS: { kind: FollowKind; icon: typeof MapPin }[] = [
  { kind: 'place', icon: MapPin },
  { kind: 'work', icon: Building2 },
  { kind: 'firm', icon: HardHat },
  { kind: 'office', icon: Landmark },
];

/** The device's list is known only once the page runs; until then, the shape of what is coming. */
export function FollowingView() {
  return useHydrated() ? <Following /> : <ListSkeleton />;
}

function Following() {
  const { lang, t } = useI18n();
  const toast = useToast();
  const state = useFollowState();
  const offline = useOffline();
  // What was shown last time, at once; then what is there now.
  const [shown, setShown] = useState<Shown | null>(readCache);
  const [status, setStatus] = useState<Status>('loading');
  const [previousVisit] = useState<string | null>(() => readFollowState().lastVisit);
  const inFlight = useRef(false);

  // Asks the server; what comes back is shown once it is here (state is set only in the callbacks).
  const load = useCallback(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    fetchUpdates()
      .then(
        (next) => {
          if (next) setShown(next);
          setStatus('ok');
        },
        () => setStatus('error'),
      )
      .finally(() => {
        inFlight.current = false;
      });
  }, []);

  const retry = useCallback(() => {
    setStatus('loading');
    load();
  }, [load]);

  useEffect(() => {
    load();
  }, [load]);

  // Online after a failure (the connection came back, or the server hiccuped): ask again, a few
  // times, waiting a little longer each time — the first try often races the network waking up.
  const retries = useRef(0);
  useEffect(() => {
    if (status === 'ok') retries.current = 0;
    if (offline || status !== 'error' || retries.current >= 5) return;
    const timer = setTimeout(() => {
      retries.current++;
      setStatus('loading');
      load();
    }, 1000 * 2 ** retries.current);
    return () => clearTimeout(timer);
  }, [offline, status, load]);

  // A signed-in device, or one with alerts on, shares its list with the server: take the server's
  // list (another device of the same account may have changed it), send what is waiting.
  useEffect(() => {
    void (async () => {
      const server = await serverFollows();
      if (!server) return;
      const s = readFollowState();
      if (server.account && !s.sync) updateFollowState((x) => startSync(x, new Date()));
      if (readFollowState().pending.length > 0) {
        await flushFollows();
      } else if (readFollowState().sync && (server.alerts || server.account)) {
        // Read again, not `s`: a device that has just started to sync (a first sign-in with nothing
        // followed here) must take the server's list now, not on its next visit.
        updateFollowState((x) => reconcile(x, server.items, 0, new Date()));
      }
    })();
  }, []);

  // What to show for each followed item, in the device's order; one not answered for yet waits.
  const display = useMemo(() => {
    const byKey = new Map((shown?.items ?? []).map((i) => [followKey(i.kind, i.id), i]));
    return state.items.map((followed) => byKey.get(followKey(followed.kind, followed.id)) ?? { pending: true as const, kind: followed.kind, id: followed.id });
  }, [shown, state.items]);
  const waiting = display.some((d) => 'pending' in d);

  // Followed elsewhere (another tab) while this page is open: ask about it.
  useEffect(() => {
    if (waiting && status === 'ok' && !offline) load();
  }, [waiting, status, offline, load]);

  const onUnfollow = useCallback(
    (item: DisplayItem) => {
      unfollowItem(item.kind, item.id);
      toast(t('follow.toast.unfollowed'));
    },
    [t, toast],
  );

  if (state.items.length === 0) {
    return (
      <div className="mt-6 flex flex-col gap-6" data-testid="following" data-status="empty">
        <EmptyState
          icon={Bell}
          title={t('follow.page.empty')}
          action={
            <Link href="/" className={buttonClass('primary', 'no-underline')}>
              {t('follow.page.emptyAction')}
            </Link>
          }
          className="py-9"
        />
        <InstallCard />
      </div>
    );
  }

  const shownItems = display.filter((d): d is DisplayItem => !('pending' in d));
  const totalNew = shownItems.reduce((sum, item) => sum + newsCount(item), 0);

  return (
    <div className="mt-4 flex flex-col gap-7" data-testid="following" data-status={status}>
      <div aria-live="polite" className="flex flex-col gap-1 text-small text-muted" data-testid="following-status">
        {status === 'error' && shown && <p className="text-fg">{offline ? t('follow.page.offline', { when: formatAgo(shown.at, lang) }) : t('follow.page.error')}</p>}
        {status === 'error' && !shown && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-fg">{t('follow.page.error')}</p>
            <Button variant="outline" onClick={retry} disabled={offline}>
              {t('common.action.retry')}
            </Button>
          </div>
        )}
        {status === 'ok' && shown && (
          <p>{totalNew > 0 ? <strong className="font-semibold text-fg">{t('follow.page.news', { n: totalNew })}</strong> : t('follow.page.nothingNew')}</p>
        )}
        {status === 'ok' && shown && previousVisit && <p>{t('follow.page.lastVisit', { when: formatAgo(previousVisit, lang) })}</p>}
        {!state.sync && <p>{t('follow.page.onDevice')}</p>}
      </div>

      <AlertsCard />

      {SECTIONS.map(({ kind, icon: Icon }) => {
        const followed = display.filter((d) => d.kind === kind);
        if (followed.length === 0) return null;
        const items = ordered(shownItems, kind);
        const pending = followed.filter((d) => 'pending' in d);
        return (
          <section key={kind} aria-labelledby={`following-${kind}`} data-section={kind}>
            <h2 id={`following-${kind}`} className="flex items-center gap-2 text-title font-semibold text-fg">
              <Icon aria-hidden className="size-5 text-muted" />
              {t(`follow.section.${kind}`)}
              <span className="num text-body font-normal text-muted">{formatNumber(followed.length, lang)}</span>
            </h2>
            <ul className="mt-3 flex flex-col gap-3">
              {items.map((item) => (
                <li key={followKey(item.kind, item.id)}>
                  {!item.found ? (
                    <FollowedMissing item={item} onUnfollow={onUnfollow} />
                  ) : item.kind === 'place' ? (
                    <FollowedPlace item={item} onUnfollow={onUnfollow} />
                  ) : item.kind === 'work' ? (
                    <FollowedWork item={item} onUnfollow={onUnfollow} />
                  ) : item.kind === 'office' ? (
                    <FollowedOffice item={item} onUnfollow={onUnfollow} />
                  ) : (
                    <FollowedFirm item={item} onUnfollow={onUnfollow} />
                  )}
                </li>
              ))}
              {pending.map((p) => (
                <li key={followKey(p.kind, p.id)}>
                  <FollowedSkeleton kind={p.kind} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <InstallCard />
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="mt-4 flex flex-col gap-3" aria-hidden>
      <span className="dm-skeleton block h-5 w-8/12" />
      <FollowedSkeleton kind="place" />
      <FollowedSkeleton kind="work" />
    </div>
  );
}
