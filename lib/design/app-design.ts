/** Two looks for the whole app. "klassisch" stays the default, so everyone can go back at any time. */
export type AppDesign = "klassisch" | "neu";

export const APP_DESIGN_COOKIE = "frl-design";

export function parseAppDesign(value: string | null | undefined): AppDesign {
  return value === "neu" ? "neu" : "klassisch";
}

/** Colours, fonts and radii of the new look; they replace the theme's values on the app root. */
export const NEU_THEME_VARIABLES: Record<string, string> = {
  "--color-primary": "#E0453A",
  "--color-secondary": "#FF9F43",
  "--color-background": "#17181D",
  "--color-background-elevated": "#1D1F25",
  "--color-card": "#22242C",
  "--color-sidebar": "#131419",
  "--color-header": "#131419",
  "--color-text": "#F4F5F7",
  "--color-text-muted": "#A3A6B1",
  "--color-border": "#33353F",
  "--color-live": "#FF4A3D",
  "--radius-card": "1.125rem",
  "--shadow-card": "0 10px 30px rgb(0 0 0 / 0.28)",
  "--font-app": 'var(--font-inter-tight), var(--font-inter), Inter, "Segoe UI", system-ui, sans-serif',
  "--font-heading": 'var(--font-inter-tight), var(--font-inter), Inter, "Segoe UI", system-ui, sans-serif',
  "--font-number": 'var(--font-inter-tight), var(--font-inter), Inter, "Segoe UI", system-ui, sans-serif',
  "--heading-weight": "800",
};
