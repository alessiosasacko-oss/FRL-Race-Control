import "server-only";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import opentype, { type Font } from "opentype.js";

const fonts = new Map<string, Font | null>();
const FONT_DIR = path.join(process.cwd(), "assets", "graphics", "fonts");

/**
 * What a piece of text is for – each role has its own typeface, like the FRL
 * broadcast graphics: wide headings, F1-style names, monospace times, signatures.
 */
export type GraphicFontRole = "text" | "display" | "mono" | "script";

const ROLE_FILES: Record<GraphicFontRole, Array<[minWeight: number, file: string]>> = {
  text: [[800, "TitilliumWeb-Black.ttf"], [600, "TitilliumWeb-Bold.ttf"], [0, "TitilliumWeb-Regular.ttf"]],
  display: [[850, "Unbounded-Black.ttf"], [0, "Unbounded-ExtraBold.ttf"]],
  mono: [[600, "JetBrainsMono-Bold.ttf"], [0, "JetBrainsMono-Medium.ttf"]],
  script: [[0, "MrsSaintDelafield-Regular.ttf"]],
};

/** Bundled OFL fonts, never OS fonts, fontconfig, CSS or a runtime HTTP request. */
function tryFont(filename: string): Font | null {
  if (fonts.has(filename)) return fonts.get(filename)!;
  let font: Font | null = null;
  const file = path.join(FONT_DIR, filename);
  if (existsSync(file)) {
    const bytes = readFileSync(file);
    font = opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  }
  fonts.set(filename, font);
  return font;
}

function loadFont(filename: string): Font {
  const font = tryFont(filename);
  if (!font) throw new Error(`RESULT_GRAPHIC_FONT_MISSING:${filename}`);
  return font;
}

/** Barlow: the original face, used when a role's font file is not there. */
function legacyFont(weight: number): Font {
  return loadFont(weight >= 800 ? "Barlow-Black.ttf" : weight >= 600 ? "Barlow-Bold.ttf" : "Barlow-Regular.ttf");
}

function roleFont(role: GraphicFontRole, weight: number): Font {
  const file = ROLE_FILES[role].find(([minWeight]) => weight >= minWeight)?.[1];
  return (file ? tryFont(file) : null) ?? legacyFont(weight);
}

export function graphicsFont(weight: number, value = "", role: GraphicFontRole = "text"): Font {
  const covers = (font: Font) => [...value].every((character) => font.charToGlyphIndex(character));
  // Keep each run in one font so kerning and baselines remain consistent.
  const primary = roleFont(role, weight);
  if (covers(primary)) return primary;
  const legacy = legacyFont(weight);
  if (covers(legacy)) return legacy;
  return loadFont(weight >= 600 ? "NotoSans-Bold.ttf" : "NotoSans-Regular.ttf");
}

export function outlineGraphicText(value: string, x: number, y: number, size: number, width: number, weight: number, anchor: string, role: GraphicFontRole = "text") {
  const normalized = value.normalize("NFC").replace(/[\u0000-\u001F\u007F]/g, " ");
  const font = graphicsFont(weight, normalized, role);
  for (const character of normalized) {
    if (!font.charToGlyphIndex(character)) throw new Error("RESULT_GRAPHIC_UNSUPPORTED_GLYPH");
  }
  const bounds = font.getPath(normalized, 0, 0, 1, { kerning: true }).getBoundingBox();
  const fittedSize = Math.min(size, width / Math.max(bounds.x2 - bounds.x1, .001));
  const origin = anchor === "end" ? x - bounds.x2 * fittedSize
    : anchor === "middle" ? x - (bounds.x1 + bounds.x2) * fittedSize / 2 : x - bounds.x1 * fittedSize;
  const outline = font.getPath(normalized, origin, y, fittedSize, { kerning: true });
  return { path: outline.toPathData(2), bounds: outline.getBoundingBox(), size: fittedSize, value: normalized };
}
