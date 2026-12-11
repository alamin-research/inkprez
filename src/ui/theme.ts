import type { Theme } from './settings.ts';

/** Window background of each theme (the --bg colour in styles.css). */
export const THEME_BACKGROUND: Record<Theme, string> = { light: '#f3f4f7', dark: '#14161b' };

/** Switch the stylesheet's colour variables (and native form controls) to a theme. */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
}
