/** Two looks for the whole app. "klassisch" stays the default, so everyone can go back at any time. */
export type AppDesign = "klassisch" | "remake";

export const APP_DESIGN_COOKIE = "frl-design";

export function parseAppDesign(value: string | null | undefined): AppDesign {
  return value === "remake" || value === "neu" ? "remake" : "klassisch";
}

/** Colours, fonts and radii of the remake; they replace the theme's values on the app root. */
/**
 * Remake look on top of the theme: shape and type only. The colours (dark,
 * light and "wie Gerät") live in globals.css under data-design="remake", so the
 * device setting can switch them without a reload.
 */
export const NEU_THEME_VARIABLES: Record<string, string> = {
  "--radius-card": "1.5rem",
  "--font-app": 'var(--font-inter-tight), var(--font-inter), Inter, "Segoe UI", system-ui, sans-serif',
  "--font-heading": 'var(--font-inter-tight), var(--font-inter), Inter, "Segoe UI", system-ui, sans-serif',
  "--font-number": 'var(--font-inter-tight), var(--font-inter), Inter, "Segoe UI", system-ui, sans-serif',
  "--heading-weight": "800",
};

/** Theme colours the remake sets itself in CSS (they must not come in inline from the classic theme). */
export const REMAKE_OWN_COLORS = [
  "--color-primary", "--color-secondary", "--color-background", "--color-background-elevated", "--color-card",
  "--color-sidebar", "--color-header", "--color-text", "--color-text-muted", "--color-border", "--color-live",
] as const;

/** Remake brightness per device: light, dark or following the device setting (default). */
export type ColorMode = "light" | "dark" | "system";
export const COLOR_MODE_COOKIE = "frl-mode";

export function parseColorMode(value: string | null | undefined): ColorMode {
  return value === "light" || value === "dark" ? value : "system";
}

export const colorModeToThemeMode = (mode: ColorMode) => (mode === "light" ? "LIGHT" : mode === "dark" ? "DARK" : "SYSTEM") as "LIGHT" | "DARK" | "SYSTEM";
