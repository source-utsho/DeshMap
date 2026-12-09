'use client';

import { Moon, Smartphone, Sun } from 'lucide-react';
import { useI18n } from '@/components/providers/I18nProvider';
import type { ThemeChoice } from '@/lib/theme';
import { setThemeChoice, useThemeChoice } from '@/lib/theme/client';
import { cn } from './cn';

const OPTIONS = [
  { choice: 'auto', icon: Smartphone, label: 'common.theme.auto' },
  { choice: 'light', icon: Sun, label: 'common.theme.light' },
  { choice: 'dark', icon: Moon, label: 'common.theme.dark' },
] as const;

export interface ThemeSwitchProps {
  /** What the server rendered (from the cookie), so the first paint already marks the right option. */
  serverChoice?: ThemeChoice;
  className?: string;
}

/** Same as the device, light, or dark (docs/DESIGN.md "Colour": dark follows the device, switchable). */
export function ThemeSwitch({ serverChoice = 'auto', className }: ThemeSwitchProps) {
  const { t } = useI18n();
  const current = useThemeChoice(serverChoice);

  return (
    <div role="radiogroup" aria-label={t('common.theme.switch')} className={cn('inline-flex rounded-full bg-surface-2 p-1', className)}>
      {OPTIONS.map(({ choice, icon: Icon, label }) => {
        const selected = current === choice;
        return (
          <button
            key={choice}
            type="button"
            role="radio"
            aria-checked={selected}
            data-testid={`theme-${choice}`}
            onClick={() => setThemeChoice(choice)}
            className={cn(
              'pressable inline-flex h-11 items-center justify-center gap-1.5 rounded-full px-3.5 text-small font-medium',
              selected ? 'bg-surface text-fg shadow-[0_0_0_1px_var(--line)]' : 'text-muted hover:text-fg',
            )}
          >
            <Icon aria-hidden className="size-4" />
            {t(label)}
          </button>
        );
      })}
    </div>
  );
}
