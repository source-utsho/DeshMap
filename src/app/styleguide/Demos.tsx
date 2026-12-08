'use client';

import { useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { Sheet, type SheetStop } from '@/components/ui/Sheet';
import { ToastView, useToast } from '@/components/ui/Toast';

/** A toast at rest, and a button that shows a real one. */
export function ToastDemo() {
  const { t } = useI18n();
  const toast = useToast();
  return (
    <div className="flex flex-col items-start gap-3">
      <ToastView message={t('nearMe.found')} />
      <Button variant="outline" onClick={() => toast(t('search.soon'))} data-testid="toast-demo">
        {t('search.soon')}
      </Button>
    </div>
  );
}

/** The real sheet in a phone-sized frame: drag the handle, or focus it and use the arrow keys. */
export function SheetDemo({ header, children }: { header: React.ReactNode; children: React.ReactNode }) {
  const { t } = useI18n();
  const [stop, setStop] = useState<SheetStop>('half');
  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label={t('sheet.handle')} className="inline-flex self-start rounded-full bg-surface-2 p-1">
        {(['peek', 'half', 'full'] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={stop === s}
            onClick={() => setStop(s)}
            className={`pressable h-11 rounded-full px-4 text-small font-medium ${stop === s ? 'bg-surface text-fg shadow-[0_0_0_1px_var(--line)]' : 'text-muted hover:text-fg'}`}
          >
            {t(`sheet.stop.${s}`)}
          </button>
        ))}
      </div>
      <div
        className="dm-shell w-full max-w-[22.5rem] overflow-hidden rounded-[1.75rem] border border-line"
        data-framed
        data-sheet-stop={stop}
        style={{ ['--shell-height' as string]: '34rem', background: 'var(--map-paper)' }}
      >
        <Sheet stop={stop} onStopChange={setStop} layout="sheet" header={header} label={t('sheet.region')}>
          {children}
        </Sheet>
      </div>
    </div>
  );
}
