// The age of the last good backup, under the /admin queue (docs/ARCHITECTURE.md "Backups and
// restore"). Quiet when it is recent; a warning when it is older than a day and two hours or there is
// none, so a backup that stopped is seen by the moderator, who is the owner.

import { DatabaseBackup } from 'lucide-react';
import { backupHealth, lastGoodBackup } from '@/lib/backup/status';
import { formatAgo, formatCount, formatDateTime } from '@/lib/format';
import { getT } from '@/lib/i18n/server';
import { cn } from '@/components/ui/cn';

export async function BackupStatus({ now = new Date() }: { now?: Date }) {
  const { t, lang } = await getT();
  const health = backupHealth(await lastGoodBackup().catch(() => null), now);
  const problem = health.state !== 'ok';
  const when = health.state === 'missing' ? null : { when: formatDateTime(health.backup.finishedAt, lang), ago: formatAgo(health.backup.finishedAt, lang, now) };
  const holds =
    health.state !== 'missing' && health.backup.rows !== null && health.backup.files !== null
      ? t('admin.backup.holds', { rows: formatCount(health.backup.rows, lang), files: formatCount(health.backup.files, lang) })
      : null;
  return (
    <div
      className={cn('flex items-start gap-3 rounded-card border bg-surface p-4', problem ? 'border-st-overdue' : 'border-line')}
      data-testid="admin-backup"
      data-state={health.state}
    >
      <span className={cn('flex size-9 flex-none items-center justify-center rounded-full bg-surface-2', problem ? 'text-st-overdue' : 'text-muted')}>
        <DatabaseBackup aria-hidden className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-small font-semibold text-fg">{t('admin.backup.title')}</p>
        <p className={cn('text-small', problem ? 'font-medium text-st-overdue' : 'text-muted')} role={problem ? 'alert' : undefined}>
          {when ? t(health.state === 'ok' ? 'admin.backup.ok' : 'admin.backup.stale', when) : t('admin.backup.missing')}
        </p>
        {holds && <p className="text-small text-muted">{holds}</p>}
      </div>
    </div>
  );
}
