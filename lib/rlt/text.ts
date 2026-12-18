import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import opentype, { type Font } from "opentype.js";
import type { TextMeasurer, TextMetrics } from "./layout";
import type { RltFontSubstitute, RltTheme } from "./theme";

const fontCache = new Map<string, Font | null>();

function loadFontFile(file: string): Font | null {
  if (fontCache.has(file)) return fontCache.get(file)!;
  let font: Font | null = null;
  if (existsSync(file)) {
    const bytes = readFileSync(file);
    font = opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  }
  fontCache.set(file, font);
  return font;
}

type Face = {
  font: Font;
  /** Original face metrics in em units: text box height and where the baseline sits in it. */
  ascender: number; descender: number; baseline: number;
  /** Size the substitute is drawn at, per 1 px of theme font size. */
  sizeFactor: number;
  /** Horizontal scale so the substitute keeps the original letter widths. */
  scaleX: number;
  /** Outline stroke width in em, or 0 for filled text. */
  outline: number;
};

const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

function capHeight(font: Font) {
  const os2 = font.tables.os2 as unknown as { sCapHeight?: number } | undefined;
  if (os2?.sCapHeight) return os2.sCapHeight / font.unitsPerEm;
  const box = font.charToGlyph("H").getBoundingBox();
  return box.y2 / font.unitsPerEm;
}

function averageUpper(font: Font) {
  return font.getAdvanceWidth(UPPER, 1) / UPPER.length;
}

function faceFor(font: Font, original: RltFontSubstitute | null): Face {
  const hhea = font.tables.hhea as unknown as { ascender: number; descender: number };
  if (!original) {
    const ascender = hhea.ascender / font.unitsPerEm;
    return { font, ascender, descender: Math.abs(hhea.descender) / font.unitsPerEm, baseline: ascender, sizeFactor: 1, scaleX: 1, outline: 0 };
  }
  const em = original.unitsPerEm || 1000;
  const sizeFactor = (original.capHeight / em) / capHeight(font);
  const scaleX = (original.averageUpperAdvance / em) / (averageUpper(font) * sizeFactor);
  return {
    font, ascender: original.ascender / em, descender: Math.abs(original.descender) / em,
    baseline: (original.baseline ?? original.ascender) / em,
    sizeFactor, scaleX: Math.max(0.75, Math.min(1.6, scaleX)),
    outline: original.outline ?? 0,
  };
}

export type TextPath = { d: string; x: number; baseline: number; scaleX: number; outline: number };

/**
 * Text in RLT themes refers to fonts by file name. Proprietary faces are replaced by the
 * free substitutes listed in the theme's `fonts.json`; their geometry follows the
 * original metrics, so boxes, baselines and widths stay where the theme expects them.
 */
export class RltTextEngine implements TextMeasurer {
  private faces = new Map<string, Face>();
  private fallback: Face;

  constructor(private theme: RltTheme, fallbackFontFile: string) {
    const fallbackFont = loadFontFile(fallbackFontFile);
    if (!fallbackFont) throw new Error(`RLT_FONT_MISSING:${fallbackFontFile}`);
    this.fallback = faceFor(fallbackFont, null);
  }

  /**
   * The theme's own font file is used when the theme ships it (with the calibrated box
   * metrics from the font map, if any); otherwise the free substitute, else the fallback.
   */
  private face(name: string): Face {
    const cached = this.faces.get(name);
    if (cached) return cached;
    const substitute = this.theme.fonts[name] ?? null;
    let face = this.fallback;
    const original = this.theme.useOriginalFonts ? this.originalFont(name) : null;
    if (original) {
      face = faceFor(original, null);
      if (substitute) {
        const em = substitute.unitsPerEm || 1000;
        face = { ...face, ascender: substitute.ascender / em, descender: Math.abs(substitute.descender) / em, baseline: (substitute.baseline ?? substitute.ascender) / em };
      }
    } else if (substitute) {
      const font = loadFontFile(path.join(this.theme.fontFilesDir, substitute.file));
      if (font) face = faceFor(font, substitute);
    }
    this.faces.set(name, face);
    return face;
  }

  private originalFont(name: string): Font | null {
    const dir = path.join(this.theme.dir, "fonts");
    for (const extension of [".ttf", ".otf", ".TTF", ".OTF"]) {
      const file = path.join(dir, name + extension);
      if (existsSync(file)) return loadFontFile(file);
    }
    return null;
  }

  /** Splits text into runs that the face can draw, using the fallback for missing glyphs. */
  private runs(face: Face, text: string): Array<{ face: Face; text: string }> {
    const runs: Array<{ face: Face; text: string }> = [];
    for (const char of text.normalize("NFC")) {
      const target = /\s/.test(char) || face.font.charToGlyphIndex(char) ? face : this.fallback;
      const last = runs[runs.length - 1];
      if (last && last.face === target) last.text += char;
      else runs.push({ face: target, text: char });
    }
    return runs;
  }

  private runWidth(run: { face: Face; text: string }, size: number, main: Face) {
    const drawSize = size * (run.face === main ? main.sizeFactor : 1);
    const scaleX = run.face === main ? main.scaleX : 1;
    return run.face.font.getAdvanceWidth(run.text, drawSize, { kerning: true }) * scaleX;
  }

  /** Empty text takes no space (RLT drops it from the layout). */
  measure(fontName: string, size: number, text: string): TextMetrics {
    if (!text) return { width: 0, ascent: 0, descent: 0, baseline: 0 };
    const face = this.face(fontName);
    const width = this.runs(face, text).reduce((sum, run) => sum + this.runWidth(run, size, face), 0);
    return { width, ascent: face.ascender * size, descent: face.descender * size, baseline: face.baseline * size };
  }

  paths(fontName: string, size: number, text: string, x: number, baseline: number): TextPath[] {
    const face = this.face(fontName);
    const out: TextPath[] = [];
    let cursor = x;
    for (const run of this.runs(face, text)) {
      const drawSize = size * (run.face === face ? face.sizeFactor : 1);
      const scaleX = run.face === face ? face.scaleX : 1;
      if (run.text.trim()) {
        const d = run.face.font.getPath(run.text, 0, 0, drawSize, { kerning: true }).toPathData(2);
        out.push({ d, x: cursor, baseline, scaleX, outline: run.face === face ? face.outline * size : 0 });
      }
      cursor += this.runWidth(run, size, face);
    }
    return out;
  }
}
