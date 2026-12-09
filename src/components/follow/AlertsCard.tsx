'use client';

// Alerts on this device (docs/SPEC.md §9): turning Web Push on and off, and saying plainly why it
// cannot be turned on where it cannot (no support, blocked, iPhone not on the Home Screen, not set
// up on the server). Turning it on puts the device's list on the server; off deletes it there.

import { Bell, BellOff, BellRing, Check } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { useOffline } from '@/components/ui/OfflineBanner';
import { useToast } from '@/components/ui/Toast';
import type { PushConfigResponse } from '@/lib/follow/api';
import { serverFollows } from '@/lib/follow/client';
import { readFollowState, updateFollowState } from '@/lib/follow/device';
import { reconcile, stopSync } from '@/lib/follow/state';
import type { FollowItem } from '@/lib/follow/types';
import { currentSubscription, pushSupport, subscribePush, unsubscribePush } from '@/lib/push/client';

type Phase = 'checking' | 'unavailable' | 'unsupported' | 'ios-install' | 'denied' | 'off' | 'on';

async function pushConfig(): Promise<PushConfigResponse | null> {
  try {
    const response = await fetch('/api/push', { cache: 'no-store' });
    return response.ok ? ((await response.json()) as PushConfigResponse) : null;
  } catch {
    return null;
  }
}

/**
 * Stores the subscription and, with it, the device's whole list (the server adds what it lacks, and
 * removes what is waiting to be removed). Also keeps the notification language current.
 */
async function sendSubscription(subscription: PushSubscription, lang: string): Promise<boolean> {
  const before = readFollowState();
  const at = new Date().toISOString();
  const removes = before.sync ? before.pending.filter((p) => p.op === 'remove') : [];
  const ops = [...before.items.map((i) => ({ op: 'add' as const, kind: i.kind, id: i.id, at })), ...removes];
  const response = await fetch('/api/push', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ subscription: subscription.toJSON(), lang, ops }),
  });
  if (!response.ok) return false;
  const answer = (await response.json()) as { items: FollowItem[] | null };
  // Everything that was waiting went with this request; what changed since is applied on top.
  const confirmed = before.sync ? before.pending.length : 0;
  updateFollowState((state) => reconcile({ ...state, sync: true }, answer.items ?? state.items, confirmed, new Date()));
  return true;
}

export function AlertsCard() {
  const { lang, t } = useI18n();
  const toast = useToast();
  const offline = useOffline();
  const [phase, setPhase] = useState<Phase>('checking');
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [busy, setBusy] = useState<'on' | 'off' | 'test' | null>(null);

  // Where things stand, and mending what drifted: a browser that lost its subscription, a server that
  // lost the device (cookies cleared), a device that lost its list (storage cleared).
  useEffect(() => {
    let live = true;
    void (async () => {
      const support = pushSupport();
      const config = await pushConfig();
      if (!live) return;
      if (config && !config.enabled) return setPhase('unavailable');
      if (support !== 'ok') return setPhase(support);
      if (!config) return setPhase(readFollowState().sync ? 'on' : 'off');
      setPublicKey(config.publicKey);
      const sub = await currentSubscription();
      const device = readFollowState();
      if (!live) return;
      if (sub && device.sync) {
        // Keeps the language and keys current; puts the list back if the server lost this device.
        await sendSubscription(sub, lang).catch(() => false);
        if (live) setPhase('on');
        return;
      }
      if (sub && !device.sync && config.subscribed) {
        // This device's storage was cleared, the server still has its list: take it back.
        const server = await serverFollows();
        if (server) updateFollowState((s) => reconcile({ ...s, sync: true, pending: [] }, server.items, 0, new Date()));
        if (live) setPhase('on');
        return;
      }
      if (!sub && (device.sync || config.subscribed)) {
        // Notifications were withdrawn in the browser: forget the list on the server too.
        await fetch('/api/push', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => null);
        updateFollowState((s) => stopSync(s));
      }
      if (live) setPhase('off');
    })();
    return () => {
      live = false;
    };
    // Once per visit; the language is read when it runs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const turnOn = useCallback(async () => {
    if (!publicKey) return;
    setBusy('on');
    try {
      const sub = await subscribePush(publicKey);
      if (!sub) {
        setPhase(pushSupport() === 'denied' ? 'denied' : 'off');
        return;
      }
      if (!(await sendSubscription(sub, lang))) throw new Error('subscribe failed');
      setPhase('on');
      toast(t('follow.alerts.turnedOn'));
    } catch {
      toast(t('follow.alerts.failed'));
    } finally {
      setBusy(null);
    }
  }, [lang, publicKey, t, toast]);

  const turnOff = useCallback(async () => {
    setBusy('off');
    try {
      const endpoint = await unsubscribePush();
      await fetch('/api/push', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify(endpoint ? { endpoint } : {}) });
      updateFollowState((s) => stopSync(s));
      setPhase('off');
      toast(t('follow.alerts.turnedOff'));
    } catch {
      toast(t('follow.page.error'));
    } finally {
      setBusy(null);
    }
  }, [t, toast]);

  const sendTest = useCallback(async () => {
    setBusy('test');
    try {
      const response = await fetch('/api/push/test', { method: 'POST' });
      toast(response.ok ? t('follow.alerts.testSent') : t('follow.alerts.failed'));
    } catch {
      toast(t('follow.alerts.failed'));
    } finally {
      setBusy(null);
    }
  }, [t, toast]);

  const note: Partial<Record<Phase, string>> = {
    unavailable: t('follow.alerts.unavailable'),
    unsupported: t('follow.alerts.unsupported'),
    'ios-install': t('follow.alerts.ios'),
    denied: t('follow.alerts.denied'),
  };
  const on = phase === 'on';
  const blocked = phase in note;

  return (
    <section
      aria-labelledby="alerts-h"
      data-testid="alerts-card"
      data-phase={phase}
      className={cn('rounded-card border p-4', on ? 'border-accent/40 bg-accent-soft/50' : 'border-line bg-surface')}
    >
      <div className="flex items-start gap-3">
        <span className={cn('flex size-10 flex-none items-center justify-center rounded-full', on ? 'bg-accent text-on-accent' : 'bg-surface-2 text-muted')}>
          {on ? <BellRing aria-hidden className="size-5" /> : blocked ? <BellOff aria-hidden className="size-5" /> : <Bell aria-hidden className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="alerts-h" className="flex flex-wrap items-baseline gap-x-2 text-card font-semibold text-fg">
            {t('follow.alerts.title')}
            {on && (
              <span className="inline-flex items-center gap-1 self-center text-small font-medium text-accent">
                <Check aria-hidden className="size-4" />
                {t('follow.alerts.on')}
              </span>
            )}
            {(phase === 'off' || blocked) && <span className="text-small font-normal text-muted">{t('follow.alerts.off')}</span>}
          </h2>
          {/* Where alerts cannot be had, why — instead of what they would do. */}
          {blocked ? (
            <p className="mt-1 text-small text-fg" data-testid="alerts-note">
              {note[phase]}
            </p>
          ) : (
            <p className="mt-1 text-small text-muted">{t('follow.alerts.body')}</p>
          )}
        </div>
      </div>

      {phase === 'checking' && <div aria-hidden className="dm-skeleton mt-4 h-12 w-56 rounded-full" />}

      {(phase === 'off' || on) && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {phase === 'off' && (
            <Button onClick={() => void turnOn()} busy={busy === 'on'} disabled={offline || !publicKey} icon={<Bell aria-hidden className="size-5" />} data-testid="alerts-on">
              {t('follow.alerts.turnOn')}
            </Button>
          )}
          {on && (
            <>
              <Button variant="outline" onClick={() => void sendTest()} busy={busy === 'test'} disabled={offline} data-testid="alerts-test">
                {t('follow.alerts.test')}
              </Button>
              <Button variant="ghost" onClick={() => void turnOff()} busy={busy === 'off'} disabled={offline} data-testid="alerts-off">
                {t('follow.alerts.turnOff')}
              </Button>
            </>
          )}
        </div>
      )}
      {offline && (phase === 'off' || on) && <p className="mt-2 text-small text-muted">{t('follow.alerts.offline')}</p>}
      {(phase === 'off' || on) && <p className="mt-3 text-caption text-muted">{t('follow.alerts.privacy')}</p>}
    </section>
  );
}
