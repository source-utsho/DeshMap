'use client';

import { LogIn } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { call } from '@/lib/contrib/client';

/** Sign-in with the moderation key (and a name for the log). */
export function AdminSignIn({ className }: { className?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const id = useId();
  const [key, setKey] = useState('');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<'admin.signin.wrong' | 'admin.signin.limited' | 'admin.action.failed' | null>(null);

  return (
    <form
      className={cn('flex flex-col gap-4', className)}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setProblem(null);
        const result = await call('/api/admin/login', { body: { key, label } });
        setBusy(false);
        if (result.ok) {
          setKey('');
          router.refresh();
        } else setProblem(result.code === 'wrong_key' ? 'admin.signin.wrong' : result.code === 'rate_limited' ? 'admin.signin.limited' : 'admin.action.failed');
      }}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-label`} className="text-small font-semibold text-fg">
          {t('admin.signin.label')}
        </label>
        <input
          id={`${id}-label`}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={80}
          autoComplete="nickname"
          aria-describedby={`${id}-label-hint`}
          className="h-12 rounded-full border border-line bg-surface px-4 text-body text-fg focus:outline-2 focus:outline-offset-2 focus:outline-accent"
          data-testid="admin-label"
        />
        <p id={`${id}-label-hint`} className="text-caption text-muted">
          {t('admin.signin.labelHint')}
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-key`} className="text-small font-semibold text-fg">
          {t('admin.signin.key')}
        </label>
        <input
          id={`${id}-key`}
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          maxLength={512}
          autoComplete="current-password"
          required
          className="h-12 rounded-full border border-line bg-surface px-4 font-mono text-body text-fg focus:outline-2 focus:outline-offset-2 focus:outline-accent"
          data-testid="admin-key"
        />
      </div>
      {problem && (
        <p role="alert" className="text-small font-medium text-st-overdue" data-testid="admin-signin-problem">
          {t(problem)}
        </p>
      )}
      <Button type="submit" variant="primary" busy={busy} disabled={!key} icon={<LogIn aria-hidden className="size-5" />} data-testid="admin-signin">
        {t('admin.signin.submit')}
      </Button>
    </form>
  );
}
