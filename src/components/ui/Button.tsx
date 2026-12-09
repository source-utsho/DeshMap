import { LoaderCircle } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from './cn';

export type ButtonVariant = 'primary' | 'soft' | 'outline' | 'ghost';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-on-accent hover:brightness-110',
  soft: 'bg-accent-soft text-accent hover:brightness-[0.97]',
  outline: 'border border-line bg-surface text-fg hover:bg-surface-2',
  ghost: 'text-fg hover:bg-surface-2',
};

// An icon never gives up its width to a long label ([&>svg]:shrink-0): squeezed, it vanished.
const BASE =
  'pressable tap inline-flex items-center justify-center gap-2 rounded-full px-5 text-body font-medium select-none disabled:opacity-50 disabled:pointer-events-none [&>svg]:shrink-0';

/** Class names of a button, for links that should look like one. */
export function buttonClass(variant: ButtonVariant = 'primary', className?: string): string {
  return cn(BASE, VARIANTS[variant], className);
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  /** Shows the spinner and blocks a second press. The label stays, so the width does not jump. */
  busy?: boolean;
  icon?: ReactNode;
  /** React 19 passes `ref` as a prop; it lands on the <button>. */
  ref?: Ref<HTMLButtonElement>;
}

/** One primary action per view (docs/DESIGN.md "Layout"); the rest are soft, outline or ghost. */
export function Button({ variant = 'primary', busy = false, icon, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={buttonClass(variant, className)}
    >
      {busy ? <LoaderCircle aria-hidden className="dm-spinner size-5" /> : icon}
      {children}
    </button>
  );
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** What the button does, in words: there is no visible text. */
  label: string;
  /** Floating buttons sit on the map and carry a shadow. */
  floating?: boolean;
  /** 'accent' marks the one primary action of a view. */
  tone?: 'plain' | 'accent';
  busy?: boolean;
}

export function IconButton({ label, floating = false, tone = 'plain', busy = false, className, children, ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      aria-label={label}
      title={label}
      aria-busy={busy || undefined}
      className={cn(
        'pressable inline-flex size-12 flex-none items-center justify-center rounded-full',
        floating && 'shadow-float',
        tone === 'accent' ? 'bg-accent text-on-accent hover:brightness-110' : floating ? 'bg-surface text-fg hover:bg-surface-2' : 'text-fg hover:bg-surface-2',
        className,
      )}
    >
      {busy ? <LoaderCircle aria-hidden className="dm-spinner size-5" /> : children}
    </button>
  );
}
