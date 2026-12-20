'use client';

// The moderators' daily queue alert, switched on per browser (POST /api/admin/push, worker job
// queue-alert). It uses the browser's one push subscription, the same as follow alerts: turning it
// off forgets this browser on the server and leaves the subscription itself alone, so the follow
// alerts of the same phone keep working.

import { BellRing } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { call } from '@/lib/contrib/client';
import { currentSubscription, pushSupport, subscribePush } from '@/lib/push/client';

type Phase = 'loading' | 'off' | 'on' | 'unsupported' | 'ios-install' | 'denied' | 'unavailable';

export function AdminAlertSwitch() {
  const { lang, t } = useI18n();
  const [phase, setPhase] = useState<Phase>('loading');
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      const support = pushSupport();
      const config = (await fetch('/api/push', { credentials: 'same-origin', cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)) as { enabled: boolean; publicKey: string | null } | null;
      if (!live) return;
      if (!config?.enabled || !config.publicKey) return setPhase('unavailable');
      if (support !== 'ok') return setPhase(support);
      setPublicKey(config.publicKey);
      const sub = await currentSubscription();
      if (!sub) return live && setPhase('off');
      const status = await call<{ on: boolean }>('/api/admin/push', { body: { action: 'status', endpoint: sub.endpoint } });
      if (live) setPhase(status.ok && status.data.on ? 'on' : 'off');
    })();
    return () => {
      live = false;
    };
  }, []);

  const turnOn = async () => {
    if (!publicKey) return;
    setBusy(true);
    setMessage(null);
    try {
      const sub = await subscribePush(publicKey);
      if (!sub) {
        setPhase(pushSupport() === 'denied' ? 'denied' : 'off');
        return;
      }
      const result = await call('/api/admin/push', { body: { action: 'on', subscription: sub.toJSON(), lang } });
      if (!result.ok) throw new Error(result.code);
      setPhase('on');
      setMessage(t('admin.alert.turnedOn'));
    } catch {
      setMessage(t('admin.alert.failed'));
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    setMessage(null);
    const sub = await currentSubscription();
    const result = sub ? await call('/api/admin/push', { body: { action: 'off', endpoint: sub.endpoint } }) : { ok: true as const };
    setBusy(false);
    if (!result.ok) return setMessage(t('admin.alert.failed'));
    setPhase('off');
    setMessage(t('admin.alert.turnedOff'));
  };

  const note =
    phase === 'unsupported' || phase === 'ios-install'
      ? t('admin.alert.unsupported')
      : phase === 'denied'
        ? t('admin.alert.denied')
        : phase === 'unavailable'
          ? t('admin.alert.unavailable')
          : phase === 'on'
            ? t('admin.alert.on')
            : t('admin.alert.body');

  return (
    <div className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 sm:flex-row sm:items-center" data-testid="admin-alert" data-phase={phase}>
      <span className="flex size-9 flex-none items-center justify-center rounded-full bg-surface-2 text-muted">
        <BellRing aria-hidden className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-small font-semibold text-fg">{t('admin.alert.title')}</p>
        <p className="text-small text-muted">{note}</p>
        {message && (
          <p className="mt-1 text-small font-medium text-fg" role="status" data-testid="admin-alert-message">
            {message}
          </p>
        )}
      </div>
      {phase === 'off' && (
        <Button variant="outline" onClick={() => void turnOn()} busy={busy} data-testid="admin-alert-on">
          {t('admin.alert.turnOn')}
        </Button>
      )}
      {phase === 'on' && (
        <Button variant="ghost" onClick={() => void turnOff()} busy={busy} data-testid="admin-alert-off">
          {t('admin.alert.turnOff')}
        </Button>
      )}
    </div>
  );
}
