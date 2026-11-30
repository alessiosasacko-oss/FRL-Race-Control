import { z } from "zod";

export const designPresets = [
  "FRL_RACING_BLUE",
  "MIDNIGHT_MOTORSPORT",
  "RACING_RED",
  "CHAMPIONSHIP_GOLD",
  "NEON_RACE_CONTROL",
  "CLEAN_LIGHT",
  "CUSTOM",
] as const;

export const themeModes = ["DARK", "LIGHT", "SYSTEM"] as const;
export const displayDensities = [
  "COMPACT",
  "STANDARD",
  "COMFORTABLE",
] as const;

export type DesignPreset = (typeof designPresets)[number];
export type ThemeMode = (typeof themeModes)[number];

export const designPresetLabels: Record<DesignPreset, string> = {
  FRL_RACING_BLUE: "FRL Racing Blue",
  MIDNIGHT_MOTORSPORT: "Midnight Motorsport",
  RACING_RED: "Racing Red",
  CHAMPIONSHIP_GOLD: "Championship Gold",
  NEON_RACE_CONTROL: "Neon Race Control",
  CLEAN_LIGHT: "Clean Light",
  CUSTOM: "Custom",
};

export const hexColorSchema = z
  .string()
  .regex(/^#[0-9A-F]{6}$/i, "Bitte eine gültige Hex-Farbe angeben.")
  .transform((value) => value.toUpperCase());

export const themeTokensSchema = z.object({
  primary: hexColorSchema,
  secondary: hexColorSchema,
  background: hexColorSchema,
  backgroundElevated: hexColorSchema,
  card: hexColorSchema,
  sidebar: hexColorSchema,
  header: hexColorSchema,
  text: hexColorSchema,
  textMuted: hexColorSchema,
  border: hexColorSchema,
  info: hexColorSchema,
  success: hexColorSchema,
  open: hexColorSchema,
  warning: hexColorSchema,
  error: hexColorSchema,
  penalty: hexColorSchema,
  archived: hexColorSchema,
  live: hexColorSchema,
  admin: hexColorSchema,
  steward: hexColorSchema,
  fia: hexColorSchema,
  teamPrincipal: hexColorSchema,
  firstPlace: hexColorSchema,
  secondPlace: hexColorSchema,
  thirdPlace: hexColorSchema,
  fastestLap: hexColorSchema,
  positionGain: hexColorSchema,
  positionLoss: hexColorSchema,
  fiaOpen: hexColorSchema,
  fiaReview: hexColorSchema,
  fiaVoting: hexColorSchema,
  fiaAccepted: hexColorSchema,
  fiaRejected: hexColorSchema,
  fiaTie: hexColorSchema,
  fiaResolved: hexColorSchema,
  fiaArchived: hexColorSchema,
}).strict();

export const pageAccentsSchema = z.object({
  dashboard: hexColorSchema,
  calendar: hexColorSchema,
  raceWeekend: hexColorSchema,
  attendance: hexColorSchema,
  results: hexColorSchema,
  championship: hexColorSchema,
  fia: hexColorSchema,
  drivers: hexColorSchema,
  teams: hexColorSchema,
  notifications: hexColorSchema,
  administration: hexColorSchema,
}).strict();

export const componentSettingsSchema = z.object({
  baseFont: z.enum(["SYSTEM", "MODERN", "HUMANIST"]).default("MODERN"),
  headingFont: z.enum(["INHERIT", "CONDENSED", "TECHNICAL"]).default("CONDENSED"),
  numberFont: z.enum(["SYSTEM_MONO", "CASCADE", "TABULAR"]).default("CASCADE"),
  radius: z.enum(["SHARP", "SOFT", "ROUNDED"]),
  shadow: z.enum(["NONE", "SUBTLE", "MEDIUM", "STRONG"]),
  glow: z.enum(["NONE", "SUBTLE", "STRONG"]),
  cardContrast: z.enum(["LOW", "NORMAL", "HIGH"]),
  borderStyle: z.enum(["NONE", "SUBTLE", "ACCENT"]),
  cardBackground: z.enum(["SOLID", "GRADIENT", "TEXTURE"]),
  texture: z.enum([
    "NONE",
    "CARBON",
    "RACING_GRID",
    "CHECKERED",
    "TRACK_LINES",
    "CONTROL_GRID",
    "GRADIENT",
  ]),
  textureIntensity: z.number().int().min(0).max(30),
  textureScope: z.enum(["HERO", "PAGES", "RACES"]),
  heroStyle: z.enum(["CINEMATIC", "RACE_CONTROL", "MINIMAL", "COMPACT"]),
  heroImage: z.boolean(),
  heroOverlay: z.number().int().min(20).max(90),
  heroGlow: z.boolean(),
  showTrackLayout: z.boolean(),
  showTeamLogo: z.boolean(),
  showCountryFlag: z.boolean(),
  showCountdown: z.boolean(),
  density: z.enum(displayDensities),
  typographyDensity: z.enum(["COMPACT", "STANDARD", "SPACIOUS"]),
  headingWeight: z.enum(["700", "800", "900"]),
  numberWeight: z.enum(["600", "700", "800", "900"]),
  uppercaseHeadings: z.boolean(),
  codeLetterSpacing: z.enum(["NORMAL", "WIDE", "EXTRA_WIDE"]),
}).strict();

export const navigationSettingsSchema = z.object({
  sidebarWidth: z.enum(["COMPACT", "WIDE"]),
  collapsible: z.boolean(),
  grouped: z.boolean(),
  logoSize: z.enum(["SMALL", "MEDIUM", "LARGE"]),
  activeStyle: z.enum(["SURFACE", "LINE", "GLOW", "COMBINED"]),
  mobileBottomNavigation: z.boolean(),
  mobileItems: z
    .array(
      z.enum([
        "dashboard",
        "calendar",
        "results",
        "attendance",
        "championship",
        "fia",
        "notifications",
        "drivers",
        "teams",
      ]),
    )
    .min(3)
    .max(5),
}).strict();

export const backgroundTypes = ["COLOR", "GRADIENT", "PATTERN", "IMAGE"] as const;
export const backgroundPatterns = [
  "NONE",
  "FINE_GRID",
  "DOTS",
  "DIAGONAL_LINES",
  "CARBON",
  "TRACK_LINES",
  "BLUEPRINT_GRID",
  "CHECKERED",
  "NOISE",
  "SPEED_LINES",
] as const;
export const backgroundScopes = ["PROTECTED_APP", "LOGIN", "DASHBOARD", "PUBLIC"] as const;

const backgroundAssetReferenceSchema = z.string().trim().max(1000).refine(
  (value) => value === "" || (() => {
    try {
      return new URL(value).protocol === "https:" && !/[<>"'()\\\u0000-\u001F]/.test(value);
    } catch {
      return false;
    }
  })(),
  "Das Hintergrundbild muss eine sichere HTTPS-Referenz sein.",
);

export const backgroundSettingsSchema = z.object({
  type: z.enum(backgroundTypes),
  color: hexColorSchema,
  colorDark: hexColorSchema,
  colorLight: hexColorSchema,
  gradientType: z.enum(["LINEAR", "RADIAL"]),
  gradientColors: z.array(hexColorSchema).min(2).max(3),
  gradientAngle: z.number().int().min(0).max(360),
  gradientPosition: z.enum(["CENTER", "TOP", "BOTTOM", "LEFT", "RIGHT"]),
  gradientIntensity: z.number().int().min(10).max(100),
  pattern: z.enum(backgroundPatterns),
  patternColor: hexColorSchema,
  patternBackgroundColor: hexColorSchema,
  patternOpacity: z.number().int().min(0).max(40),
  patternScale: z.number().int().min(20).max(200),
  patternSpacing: z.number().int().min(4).max(100),
  patternRotation: z.number().int().min(-180).max(180),
  patternContrast: z.number().int().min(50).max(200),
  patternBlendMode: z.enum(["NORMAL", "SCREEN", "OVERLAY", "SOFT_LIGHT"]),
  assetPath: backgroundAssetReferenceSchema,
  imageFit: z.enum(["COVER", "CONTAIN", "AUTO"]),
  imagePositionX: z.number().int().min(0).max(100),
  imagePositionY: z.number().int().min(0).max(100),
  imageOpacity: z.number().int().min(0).max(100),
  imageBlur: z.number().int().min(0).max(24),
  imageBrightness: z.number().int().min(25).max(175),
  imageContrast: z.number().int().min(25).max(175),
  imageSaturation: z.number().int().min(0).max(200),
  imageAttachment: z.enum(["FIXED", "SCROLL"]),
  overlayColor: hexColorSchema,
  overlayOpacity: z.number().int().min(0).max(90),
  contentDim: z.number().int().min(0).max(50),
  navigationEmphasis: z.boolean(),
  glassSurfaces: z.boolean(),
  scopes: z.array(z.enum(backgroundScopes)).min(1).max(4).refine(
    (values) => new Set(values).size === values.length,
    "Jeder Geltungsbereich darf nur einmal gewählt werden.",
  ),
}).strict();

export type BackgroundSettings = z.infer<typeof backgroundSettingsSchema>;

export const defaultBackgroundSettings: BackgroundSettings = {
  type: "GRADIENT",
  color: "#07111F",
  colorDark: "#07111F",
  colorLight: "#F5F7FA",
  gradientType: "LINEAR",
  gradientColors: ["#07111F", "#0B1628", "#05080E"],
  gradientAngle: 145,
  gradientPosition: "CENTER",
  gradientIntensity: 88,
  pattern: "NONE",
  patternColor: "#1F6BFF",
  patternBackgroundColor: "#07111F",
  patternOpacity: 12,
  patternScale: 100,
  patternSpacing: 28,
  patternRotation: 0,
  patternContrast: 100,
  patternBlendMode: "SCREEN",
  assetPath: "",
  imageFit: "COVER",
  imagePositionX: 50,
  imagePositionY: 50,
  imageOpacity: 100,
  imageBlur: 0,
  imageBrightness: 80,
  imageContrast: 110,
  imageSaturation: 90,
  imageAttachment: "FIXED",
  overlayColor: "#020617",
  overlayOpacity: 55,
  contentDim: 10,
  navigationEmphasis: true,
  glassSurfaces: false,
  scopes: ["PROTECTED_APP"],
};

export const designThemeConfigSchema = z.object({
  name: z.string().trim().min(3).max(160),
  preset: z.enum(designPresets),
  defaultMode: z.enum(themeModes),
  allowDarkMode: z.boolean(),
  allowLightMode: z.boolean(),
  allowSystemMode: z.boolean(),
  allowUserModeOverride: z.boolean(),
  darkTokens: themeTokensSchema,
  lightTokens: themeTokensSchema,
  pageAccents: pageAccentsSchema,
  componentSettings: componentSettingsSchema,
  navigationSettings: navigationSettingsSchema,
  backgroundSettings: backgroundSettingsSchema.default(defaultBackgroundSettings),
}).strict().superRefine((config, context) => {
  const allowed = {
    DARK: config.allowDarkMode,
    LIGHT: config.allowLightMode,
    SYSTEM: config.allowSystemMode,
  } as const;
  if (!Object.values(allowed).some(Boolean)) {
    context.addIssue({ code: "custom", path: ["allowDarkMode"], message: "Mindestens ein Farbmodus muss erlaubt sein." });
  }
  if (!allowed[config.defaultMode]) {
    context.addIssue({ code: "custom", path: ["defaultMode"], message: "Der Standardmodus muss erlaubt sein." });
  }
});

export type ThemeTokens = z.infer<typeof themeTokensSchema>;
export type PageAccents = z.infer<typeof pageAccentsSchema>;
export type ComponentSettings = z.infer<typeof componentSettingsSchema>;
export type NavigationSettings = z.infer<typeof navigationSettingsSchema>;
export type DesignThemeConfig = z.infer<typeof designThemeConfigSchema>;

/**
 * Broadcast base palette: neutral graphite surfaces (no navy tint) with
 * motorsport-TV accents. Presets only recolor brand/secondary on top.
 */
const baseDark: ThemeTokens = {
  primary: "#E10600",
  secondary: "#00D2BE",
  background: "#070709",
  backgroundElevated: "#101014",
  card: "#141419",
  sidebar: "#0B0B0E",
  header: "#0B0B0E",
  text: "#F4F4F6",
  textMuted: "#9A9AA8",
  border: "#2A2A33",
  info: "#38BDF8",
  success: "#2FD27A",
  open: "#60A5FA",
  warning: "#FFB020",
  error: "#FF4D6D",
  penalty: "#FF8A3D",
  archived: "#8A8A96",
  live: "#00D2BE",
  admin: "#A78BFA",
  steward: "#2DD4BF",
  fia: "#F43F5E",
  teamPrincipal: "#C084FC",
  firstPlace: "#FFD24A",
  secondPlace: "#C9CED6",
  thirdPlace: "#D9894A",
  fastestLap: "#B05CFF",
  positionGain: "#2FD27A",
  positionLoss: "#FF4D6D",
  fiaOpen: "#60A5FA",
  fiaReview: "#FB923C",
  fiaVoting: "#A78BFA",
  fiaAccepted: "#34D399",
  fiaRejected: "#FB7185",
  fiaTie: "#FBBF24",
  fiaResolved: "#22C55E",
  fiaArchived: "#94A3B8",
};

const baseLight: ThemeTokens = {
  ...baseDark,
  primary: "#C40500",
  secondary: "#00897B",
  background: "#F3F3F5",
  backgroundElevated: "#FFFFFF",
  card: "#FFFFFF",
  sidebar: "#EBEBEF",
  header: "#FFFFFF",
  text: "#111114",
  textMuted: "#55555F",
  border: "#D6D6DE",
  info: "#0369A1",
  success: "#047857",
  open: "#1D4ED8",
  warning: "#B45309",
  error: "#BE123C",
  penalty: "#C2410C",
  archived: "#475569",
  live: "#0E7490",
  admin: "#6D28D9",
  steward: "#0F766E",
  fia: "#BE123C",
  teamPrincipal: "#7E22CE",
  firstPlace: "#A16207",
  secondPlace: "#475569",
  thirdPlace: "#C2410C",
  fastestLap: "#A21CAF",
  positionGain: "#15803D",
  positionLoss: "#B91C1C",
  fiaOpen: "#1D4ED8",
  fiaReview: "#C2410C",
  fiaVoting: "#6D28D9",
  fiaAccepted: "#047857",
  fiaRejected: "#BE123C",
  fiaTie: "#B45309",
  fiaResolved: "#15803D",
  fiaArchived: "#475569",
};

const defaultPageAccents: PageAccents = {
  dashboard: "#E10600",
  calendar: "#00D2BE",
  raceWeekend: "#2FD27A",
  attendance: "#2DD4BF",
  results: "#E10600",
  championship: "#FFD24A",
  fia: "#F43F5E",
  drivers: "#E10600",
  teams: "#00D2BE",
  notifications: "#A78BFA",
  administration: "#A78BFA",
};

const defaultComponents: ComponentSettings = {
  baseFont: "MODERN",
  headingFont: "CONDENSED",
  numberFont: "TABULAR",
  radius: "SOFT",
  shadow: "MEDIUM",
  glow: "NONE",
  cardContrast: "NORMAL",
  borderStyle: "SUBTLE",
  cardBackground: "SOLID",
  texture: "NONE",
  textureIntensity: 8,
  textureScope: "PAGES",
  heroStyle: "RACE_CONTROL",
  heroImage: true,
  heroOverlay: 65,
  heroGlow: true,
  showTrackLayout: true,
  showTeamLogo: true,
  showCountryFlag: true,
  showCountdown: true,
  density: "STANDARD",
  typographyDensity: "STANDARD",
  headingWeight: "900",
  numberWeight: "800",
  uppercaseHeadings: false,
  codeLetterSpacing: "WIDE",
};

const defaultNavigation: NavigationSettings = {
  sidebarWidth: "WIDE",
  collapsible: true,
  grouped: true,
  logoSize: "MEDIUM",
  activeStyle: "COMBINED",
  mobileBottomNavigation: true,
  mobileItems: ["dashboard", "calendar", "championship", "results"],
};

function recolor(
  dark: Partial<ThemeTokens>,
  light: Partial<ThemeTokens>,
  accents: Partial<PageAccents>,
): Omit<DesignThemeConfig, "name" | "preset"> {
  return {
    defaultMode: "DARK",
    allowDarkMode: true,
    allowLightMode: true,
    allowSystemMode: true,
    allowUserModeOverride: true,
    darkTokens: { ...baseDark, ...dark },
    lightTokens: { ...baseLight, ...light },
    pageAccents: { ...defaultPageAccents, ...accents },
    componentSettings: { ...defaultComponents },
    navigationSettings: { ...defaultNavigation },
    backgroundSettings: structuredClone(defaultBackgroundSettings),
  };
}

export const themePresets: Record<DesignPreset, DesignThemeConfig> = {
  FRL_RACING_BLUE: {
    name: "FRL Racing Blue",
    preset: "FRL_RACING_BLUE",
    ...recolor(
      { primary: "#3B82F6", secondary: "#22D3EE" },
      { primary: "#1D4ED8", secondary: "#0369A1" },
      { dashboard: "#38BDF8", results: "#60A5FA", drivers: "#818CF8" },
    ),
  },
  MIDNIGHT_MOTORSPORT: {
    name: "Midnight Motorsport",
    preset: "MIDNIGHT_MOTORSPORT",
    ...recolor(
      { primary: "#2563EB", secondary: "#60A5FA", card: "#111827" },
      { primary: "#1D4ED8", secondary: "#2563EB" },
      { dashboard: "#60A5FA", results: "#3B82F6" },
    ),
  },
  RACING_RED: {
    name: "FRL Broadcast",
    preset: "RACING_RED",
    ...recolor({}, {}, {}),
  },
  CHAMPIONSHIP_GOLD: {
    name: "Championship Gold",
    preset: "CHAMPIONSHIP_GOLD",
    ...recolor(
      { primary: "#EAB308", secondary: "#3B82F6", card: "#121827" },
      { primary: "#A16207", secondary: "#1D4ED8" },
      { dashboard: "#EAB308", championship: "#FACC15" },
    ),
  },
  NEON_RACE_CONTROL: {
    name: "Neon Race Control",
    preset: "NEON_RACE_CONTROL",
    ...recolor(
      { primary: "#06B6D4", secondary: "#A855F7", card: "#0D1724" },
      { primary: "#0E7490", secondary: "#7E22CE" },
      { dashboard: "#22D3EE", notifications: "#C084FC", fia: "#F472B6" },
    ),
  },
  CLEAN_LIGHT: {
    name: "Clean Light",
    preset: "CLEAN_LIGHT",
    ...recolor({}, {}, {}),
    defaultMode: "LIGHT",
  },
  CUSTOM: {
    name: "Custom",
    preset: "CUSTOM",
    ...recolor({}, {}, {}),
  },
};

/** Fallback when no theme is published: the broadcast look. */
export const defaultDesignTheme = themePresets.RACING_RED;

function channel(hex: string, start: number): number {
  return Number.parseInt(hex.slice(start, start + 2), 16) / 255;
}

function luminance(hex: string): number {
  const normalized = hexColorSchema.parse(hex);
  const values = [channel(normalized, 1), channel(normalized, 3), channel(normalized, 5)]
    .map((value) =>
      value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
    );
  return 0.2126 * values[0] + 0.7152 * values[1] + 0.0722 * values[2];
}

export function contrastRatio(foreground: string, background: string): number {
  const lighter = Math.max(luminance(foreground), luminance(background));
  const darker = Math.min(luminance(foreground), luminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}

export function readableTextColor(background: string): "#FFFFFF" | "#0F172A" {
  return contrastRatio("#FFFFFF", background) >= contrastRatio("#0F172A", background)
    ? "#FFFFFF"
    : "#0F172A";
}

export function themeContrastWarnings(config: DesignThemeConfig): string[] {
  const warnings: string[] = [];
  for (const [mode, tokens] of [
    ["Dark", config.darkTokens],
    ["Light", config.lightTokens],
  ] as const) {
    if (contrastRatio(tokens.text, tokens.background) < 4.5) {
      warnings.push(`${mode}: Text auf Hintergrund`);
    }
    if (contrastRatio(tokens.text, tokens.card) < 4.5) {
      warnings.push(`${mode}: Text auf Karten`);
    }
    if (contrastRatio(readableTextColor(tokens.primary), tokens.primary) < 4.5) {
      warnings.push(`${mode}: Text auf Hauptfarbe`);
    }
    if (contrastRatio(tokens.textMuted, tokens.background) < 3) {
      warnings.push(`${mode}: Sekundärtext auf Hintergrund`);
    }
  }
  if (config.backgroundSettings.type === "IMAGE" && config.backgroundSettings.assetPath && config.backgroundSettings.overlayOpacity < 25) {
    warnings.push("Bildhintergrund: Ein stärkeres Overlay verbessert die Lesbarkeit");
  }
  if (config.backgroundSettings.glassSurfaces && config.backgroundSettings.contentDim < 8) {
    warnings.push("Glasflächen: Der Inhaltskontrast ist möglicherweise zu gering");
  }
  return warnings;
}

const patternImages: Record<(typeof backgroundPatterns)[number], string> = {
  NONE: "none",
  FINE_GRID: "linear-gradient(var(--app-pattern-color) 1px, transparent 1px), linear-gradient(90deg, var(--app-pattern-color) 1px, transparent 1px)",
  DOTS: "radial-gradient(circle, var(--app-pattern-color) 1.2px, transparent 1.4px)",
  DIAGONAL_LINES: "repeating-linear-gradient(135deg, var(--app-pattern-color) 0 1px, transparent 1px 12px)",
  CARBON: "linear-gradient(45deg, var(--app-pattern-color) 25%, transparent 25% 75%, var(--app-pattern-color) 75%), linear-gradient(45deg, var(--app-pattern-color) 25%, transparent 25% 75%, var(--app-pattern-color) 75%)",
  TRACK_LINES: "radial-gradient(ellipse at 15% 115%, transparent 0 42%, var(--app-pattern-color) 43% 44%, transparent 45%), radial-gradient(ellipse at 90% -15%, transparent 0 48%, var(--app-pattern-color) 49% 50%, transparent 51%)",
  BLUEPRINT_GRID: "linear-gradient(var(--app-pattern-color) 1px, transparent 1px), linear-gradient(90deg, var(--app-pattern-color) 1px, transparent 1px), linear-gradient(color-mix(in srgb, var(--app-pattern-color) 45%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--app-pattern-color) 45%, transparent) 1px, transparent 1px)",
  CHECKERED: "conic-gradient(var(--app-pattern-color) 25%, transparent 0 50%, var(--app-pattern-color) 0 75%, transparent 0)",
  NOISE: "radial-gradient(circle at 20% 30%, var(--app-pattern-color) 0 0.6px, transparent 0.8px), radial-gradient(circle at 75% 68%, var(--app-pattern-color) 0 0.5px, transparent 0.8px)",
  SPEED_LINES: "repeating-linear-gradient(165deg, transparent 0 18px, var(--app-pattern-color) 19px 20px, transparent 21px 44px)",
};

export function backgroundPresentation(settings: BackgroundSettings, mode: "DARK" | "LIGHT") {
  const modeColor = mode === "LIGHT" ? settings.colorLight : settings.colorDark;
  const fallbackColor = settings.type === "IMAGE" ? settings.color : modeColor;
  const gradientDirection = settings.gradientType === "RADIAL"
    ? `circle at ${settings.gradientPosition.toLowerCase()}`
    : `${settings.gradientAngle}deg`;
  const gradientColors = settings.gradientColors.map((color) =>
    `color-mix(in srgb, ${color} ${settings.gradientIntensity}%, ${fallbackColor})`,
  ).join(", ");
  const image = settings.type === "IMAGE" && settings.assetPath
    ? `url("${settings.assetPath}")`
    : settings.type === "GRADIENT"
      ? `${settings.gradientType === "RADIAL" ? "radial" : "linear"}-gradient(${gradientDirection}, ${gradientColors})`
      : settings.type === "PATTERN"
        ? patternImages[settings.pattern]
        : "none";
  return {
    fallbackColor: settings.type === "PATTERN" ? settings.patternBackgroundColor : fallbackColor,
    image,
    size: settings.type === "IMAGE"
      ? settings.imageFit.toLowerCase()
      : settings.type === "PATTERN"
        ? `${Math.max(8, Math.round(settings.patternSpacing * settings.patternScale / 100))}px ${Math.max(8, Math.round(settings.patternSpacing * settings.patternScale / 100))}px`
        : "cover",
    position: settings.type === "IMAGE" ? `${settings.imagePositionX}% ${settings.imagePositionY}%` : "center",
    repeat: settings.type === "IMAGE" ? "no-repeat" : "repeat",
    opacity: settings.type === "IMAGE" ? settings.imageOpacity / 100 : settings.type === "PATTERN" ? settings.patternOpacity / 100 : 1,
    filter: settings.type === "IMAGE"
      ? `blur(${settings.imageBlur}px) brightness(${settings.imageBrightness}%) contrast(${settings.imageContrast}%) saturate(${settings.imageSaturation}%)`
      : settings.type === "PATTERN"
        ? `contrast(${settings.patternContrast}%)`
        : "none",
    rotation: settings.type === "PATTERN" ? settings.patternRotation : 0,
    blendMode: settings.patternBlendMode.toLowerCase().replace("_", "-"),
    overlayColor: settings.overlayColor,
    overlayOpacity: settings.overlayOpacity / 100,
  };
}

export const assetReferenceSchema = z.string().trim().max(1000).refine(
  (value) =>
    value === "" ||
    value.startsWith("/assets/tracks/") ||
    (() => {
      try {
        return new URL(value).protocol === "https:" && !/[<>"'()\\\u0000-\u001F]/.test(value);
      } catch {
        return false;
      }
    })(),
  "Asset muss ein sicherer HTTPS- oder Track-Asset-Pfad sein.",
);

export const teamLogoReferenceSchema = z.string().trim().max(1000).refine(
  (value) =>
    value === "" ||
    value.startsWith("/assets/teams/") ||
    (() => {
      try {
        return new URL(value).protocol === "https:" && !/[<>"'()\\\u0000-\u001F]/.test(value);
      } catch {
        return false;
      }
    })(),
  "Logo muss ein sicherer HTTPS- oder Team-Asset-Pfad sein.",
);

export function validateSvgAsset(svg: string): string {
  const unsafe = [
    /<script\b/i,
    /<foreignObject\b/i,
    /\son\w+\s*=/i,
    /javascript\s*:/i,
    /<style\b/i,
    /@import/i,
    /url\s*\(/i,
    /(?:href|xlink:href)\s*=\s*["']https?:/i,
    /<!ENTITY/i,
    /<\?xml-stylesheet/i,
  ];
  if (!/^\s*<svg\b/i.test(svg) || unsafe.some((pattern) => pattern.test(svg))) {
    throw new Error("UNSAFE_SVG");
  }
  return svg;
}

const tokenCssNames: Record<keyof ThemeTokens, string> = {
  primary: "--color-primary",
  secondary: "--color-secondary",
  background: "--color-background",
  backgroundElevated: "--color-background-elevated",
  card: "--color-card",
  sidebar: "--color-sidebar",
  header: "--color-header",
  text: "--color-text",
  textMuted: "--color-text-muted",
  border: "--color-border",
  info: "--color-info",
  success: "--color-success",
  open: "--color-open",
  warning: "--color-warning",
  error: "--color-danger",
  penalty: "--color-penalty",
  archived: "--color-archived",
  live: "--color-live",
  admin: "--color-admin",
  steward: "--color-steward",
  fia: "--color-fia",
  teamPrincipal: "--color-team-principal",
  firstPlace: "--color-position-1",
  secondPlace: "--color-position-2",
  thirdPlace: "--color-position-3",
  fastestLap: "--color-fastest-lap",
  positionGain: "--color-position-gain",
  positionLoss: "--color-position-loss",
  fiaOpen: "--color-fia-open",
  fiaReview: "--color-fia-review",
  fiaVoting: "--color-fia-voting",
  fiaAccepted: "--color-fia-accepted",
  fiaRejected: "--color-fia-rejected",
  fiaTie: "--color-fia-tie",
  fiaResolved: "--color-fia-resolved",
  fiaArchived: "--color-fia-archived",
};

export function themeCssVariables(
  config: DesignThemeConfig,
  mode: "DARK" | "LIGHT",
): Record<string, string> {
  const tokens = mode === "LIGHT" ? config.lightTokens : config.darkTokens;
  const variables = Object.fromEntries(
    Object.entries(tokens).map(([key, value]) => [
      tokenCssNames[key as keyof ThemeTokens],
      value,
    ]),
  );
  for (const [key, value] of Object.entries(config.pageAccents)) {
    variables[`--accent-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`] = value;
  }
  return variables;
}
