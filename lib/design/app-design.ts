/** Two looks for the whole app. "klassisch" stays the default, so everyone can go back at any time. */
export type AppDesign = "klassisch" | "remake";

export const APP_DESIGN_COOKIE = "frl-design";

export function parseAppDesign(value: string | null | undefined): AppDesign {
  return value === "remake" || value === "neu" ? "remake" : "klassisch";
}

/** Colours, fonts and radii of the remake; they replace the theme's values on the app root. */
export const NEU_THEME_VARIABLES: Record<string, string> = {
  "--color-primary": "#1460FF",
  "--color-secondary": "#00D8FF",
  "--color-background": "#0B0B0C",
  "--color-background-elevated": "#121316",
  "--color-card": "#16171B",
  "--color-sidebar": "#0B0B0C",
  "--color-header": "#0B0B0C",
  "--color-text": "#F4F5F7",
  "--color-text-muted": "#A3A6B1",
  "--color-border": "#26272D",
  "--color-live": "#FF4A3D",
  "--radius-card": "1.5rem",
  "--shadow-card": "0 10px 30px rgb(0 0 0 / 0.28)",
  "--font-app": 'var(--font-inter-tight), var(--font-inter), Inter, "Segoe UI", system-ui, sans-serif',
  "--font-heading": 'var(--font-inter-tight), var(--font-inter), Inter, "Segoe UI", system-ui, sans-serif',
  "--font-number": 'var(--font-inter-tight), var(--font-inter), Inter, "Segoe UI", system-ui, sans-serif',
  "--heading-weight": "800",
};
