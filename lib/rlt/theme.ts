import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { parseLenientJson } from "./json";

export type RawBlock = Record<string, unknown>;

/** Components, styles and triggers of one level (theme, layout or layer). */
export type ResourceSet = {
  components: Map<string, RawBlock>;
  styles: Map<string, RawBlock>;
  triggers: Map<string, RawBlock>;
  vars: Record<string, unknown>;
  /** Absolute folder that holds this level's images, if any. */
  imagesDir: string | null;
};

export type RltLayer = { name: string; root: RawBlock; resources: ResourceSet };
export type RltLayout = {
  folder: string;
  renderType: string;
  renderVersion: number;
  caption: string;
  layers: RltLayer[];
  resources: ResourceSet;
};
export type RltPublicProperty = { Name: string; PublicName?: string; Type?: string; DefaultValue?: unknown; EnumValues?: string[]; Category?: string };
export type RltLocalization = { id: string; name: string; strings: Record<string, string>; vars: Record<string, unknown> };
export type RltFontSubstitute = {
  /** Free font file inside the theme's `fonts` folder that is drawn instead. */
  file: string;
  /** Metrics of the original face (font units, 1000 = font size) so layouts keep their geometry. */
  unitsPerEm: number; ascender: number; descender: number; capHeight: number; averageUpperAdvance: number;
  /** Distance from the top of the text box to the baseline as RLT draws it (defaults to the ascender). */
  baseline?: number;
  /** Draw only the outline, stroke width in em (outline number faces). */
  outline?: number;
};
export type RltTheme = {
  dir: string;
  id: string;
  name: string;
  author: string;
  version: string;
  defaultLocalizationId: string | null;
  globals: Record<string, unknown>;
  publicProperties: RltPublicProperty[];
  localizations: Map<string, RltLocalization>;
  resources: ResourceSet;
  layouts: Map<string, RltLayout>;
  /** FontName → substitute (from the theme's `fonts.json` or a shared font map). */
  fonts: Record<string, RltFontSubstitute>;
  /** Folder holding the substitute font files. */
  fontFilesDir: string;
  /** Draw with the font files inside the theme folder when present. */
  useOriginalFonts: boolean;
};

function readJson(file: string): unknown {
  return parseLenientJson(readFileSync(file, "utf8"));
}

function jsonFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...jsonFiles(full));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith(".json")) out.push(full);
  }
  return out.sort();
}

function isRecord(value: unknown): value is RawBlock {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Registers every item by its name and (for single-item files) by "/relative/path" without extension. */
function loadNamed(dir: string, nameKey: string): Map<string, RawBlock> {
  const map = new Map<string, RawBlock>();
  for (const file of jsonFiles(dir)) {
    const data = readJson(file);
    const items = Array.isArray(data) ? data.filter(isRecord) : isRecord(data) ? [data] : [];
    const relative = "/" + path.relative(dir, file).replace(/\\/g, "/").replace(/\.json$/i, "");
    if (items.length === 1) map.set(relative, items[0]);
    for (const item of items) {
      const name = item[nameKey];
      if (typeof name === "string" && name) map.set(name, item);
    }
  }
  return map;
}

function loadVars(dir: string): Record<string, unknown> {
  const vars: Record<string, unknown> = {};
  for (const file of jsonFiles(dir)) {
    const data = readJson(file);
    if (isRecord(data)) Object.assign(vars, data);
  }
  return vars;
}

function loadResources(dir: string): ResourceSet {
  return {
    components: loadNamed(path.join(dir, "components"), "ComponentName"),
    styles: loadNamed(path.join(dir, "styles"), "StyleName"),
    triggers: loadNamed(path.join(dir, "triggers"), "TriggerName"),
    vars: loadVars(path.join(dir, "vars")),
    imagesDir: existsSync(path.join(dir, "images")) ? path.join(dir, "images") : null,
  };
}

function loadLayout(dir: string, folder: string): RltLayout | null {
  const descriptionFile = path.join(dir, "layout_description.json");
  if (!existsSync(descriptionFile)) return null;
  const description = readJson(descriptionFile) as Record<string, unknown>;
  const layers: RltLayer[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.name.toLowerCase().startsWith("layer")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase().endsWith(".json")) {
      const data = readJson(full) as RawBlock;
      if (isRecord(data.BlockRoot)) layers.push({ name: entry.name.replace(/\.json$/i, ""), root: data.BlockRoot, resources: emptyResources() });
    } else if (entry.isDirectory()) {
      const file = readdirSync(full).find((name) => name.toLowerCase().endsWith(".json") && statSync(path.join(full, name)).isFile());
      if (!file) continue;
      const data = readJson(path.join(full, file)) as RawBlock;
      if (isRecord(data.BlockRoot)) layers.push({ name: entry.name, root: data.BlockRoot, resources: loadResources(full) });
    }
  }
  return {
    folder,
    renderType: String(description.RenderType ?? ""),
    renderVersion: Number(description.RenderVersion ?? 1) || 1,
    caption: String(description.RenderCaption ?? description.LayoutName ?? folder),
    layers,
    resources: loadResources(dir),
  };
}

export function emptyResources(): ResourceSet {
  return { components: new Map(), styles: new Map(), triggers: new Map(), vars: {}, imagesDir: null };
}

const themes = new Map<string, RltTheme>();

function fontMap(file: string): Record<string, RltFontSubstitute> {
  const data = readJson(file) as Record<string, unknown>;
  const out: Record<string, RltFontSubstitute> = {};
  for (const [name, value] of Object.entries(data)) if (!name.startsWith("$") && isRecord(value)) out[name] = value as unknown as RltFontSubstitute;
  return out;
}

/**
 * Loads (and caches) a theme folder in the RLT format. Fonts come from the theme's own
 * `fonts.json`, or from `<fontMapsDir>/<ThemeId>.json` for themes uploaded as they are.
 */
export function loadRltTheme(dir: string, options: { fontMapsDir?: string; useOriginalFonts?: boolean } = {}): RltTheme {
  const cached = themes.get(dir);
  if (cached) return cached;
  const description = readJson(path.join(dir, "theme_description.json")) as Record<string, unknown>;
  const globalsDir = path.join(dir, "globals");
  const globals = existsSync(path.join(globalsDir, "global_vars.json")) ? readJson(path.join(globalsDir, "global_vars.json")) as Record<string, unknown> : {};
  const publicFile = path.join(globalsDir, "public_properties.json");
  const publicProperties = existsSync(publicFile) ? ((readJson(publicFile) as { Properties?: RltPublicProperty[] }).Properties ?? []) : [];
  const localizations = new Map<string, RltLocalization>();
  for (const file of jsonFiles(path.join(dir, "localizations"))) {
    const data = readJson(file) as { Id?: string; Name?: string; Strings?: Record<string, string>; Vars?: Record<string, unknown> };
    if (data.Id) localizations.set(data.Id, { id: data.Id, name: data.Name ?? data.Id, strings: data.Strings ?? {}, vars: data.Vars ?? {} });
  }
  const layouts = new Map<string, RltLayout>();
  const layoutsDir = path.join(dir, "layouts");
  if (existsSync(layoutsDir)) {
    for (const entry of readdirSync(layoutsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const layout = loadLayout(path.join(layoutsDir, entry.name), entry.name);
      if (layout) layouts.set(entry.name, layout);
    }
  }
  const id = String(description.ThemeId ?? path.basename(dir));
  const ownFonts = path.join(dir, "fonts.json");
  const sharedFonts = options.fontMapsDir ? path.join(options.fontMapsDir, `${id}.json`) : null;
  const useShared = !existsSync(ownFonts) && sharedFonts !== null && existsSync(sharedFonts);
  const theme: RltTheme = {
    dir,
    id,
    name: String(description.Name ?? path.basename(dir)),
    author: String(description.Author ?? ""),
    version: String(description.Version ?? ""),
    defaultLocalizationId: typeof description.DefaultLocalizationId === "string" ? description.DefaultLocalizationId : null,
    globals,
    publicProperties,
    localizations,
    resources: loadResources(dir),
    layouts,
    fonts: existsSync(ownFonts) ? fontMap(ownFonts) : useShared ? fontMap(sharedFonts!) : {},
    fontFilesDir: useShared ? options.fontMapsDir! : path.join(dir, "fonts"),
    useOriginalFonts: options.useOriginalFonts ?? false,
  };
  themes.set(dir, theme);
  return theme;
}

/** Default values of all public properties (the theme options a user can change in RLT). */
export function publicPropertyDefaults(theme: RltTheme): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const property of theme.publicProperties) {
    if (property.DefaultValue !== undefined && property.DefaultValue !== null) out[property.Name] = property.DefaultValue;
  }
  return out;
}

export function findLayout(theme: RltTheme, renderType: string, version = 1): RltLayout | null {
  for (const layout of theme.layouts.values()) {
    if (layout.renderType === renderType && layout.renderVersion === version) return layout;
  }
  return null;
}
