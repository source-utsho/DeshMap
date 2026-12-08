// Theme: light by default, dark follows the device, and the visitor can pin either one
// (docs/DESIGN.md "Colour"). The choice is a cookie so the server renders the right theme with no flash.

export const THEMES = ['light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];
/** What the switch offers: follow the device, or pin a theme. */
export type ThemeChoice = Theme | 'auto';

export const THEME_COOKIE = 'theme';
export const THEME_EVENT = 'deshmap:theme';

export function parseThemeChoice(value: string | null | undefined): ThemeChoice {
  return value === 'light' || value === 'dark' ? value : 'auto';
}

/** The theme actually on screen for a choice and a device preference. */
export function resolveTheme(choice: ThemeChoice, deviceIsDark: boolean): Theme {
  if (choice === 'auto') return deviceIsDark ? 'dark' : 'light';
  return choice;
}

/** The cookie string that stores a choice; 'auto' deletes the cookie. */
export function themeCookie(choice: ThemeChoice): string {
  const base = `${THEME_COOKIE}=`;
  const tail = '; path=/; samesite=lax';
  if (choice === 'auto') return `${base}${tail}; max-age=0`;
  return `${base}${choice}${tail}; max-age=31536000`;
}
