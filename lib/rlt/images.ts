import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import type { Colorize, ImageRef, ImageSizes } from "./layout";

type Loaded = { buffer: Buffer; width: number; height: number };

const dirListings = new Map<string, Map<string, string>>();

/** Theme files are referenced case-insensitively ("flags/Saudi Arabia.png" → "saudi arabia.png"). */
function findFile(dir: string, relative: string): string | null {
  const exact = path.join(dir, relative);
  if (!path.resolve(exact).startsWith(path.resolve(dir))) return null;
  if (existsSync(exact)) return exact;
  let current = dir;
  for (const part of relative.split(/[\\/]+/).filter(Boolean)) {
    let listing = dirListings.get(current);
    if (!listing) {
      listing = new Map();
      if (existsSync(current)) for (const entry of readdirSync(current)) listing.set(entry.toLowerCase(), entry);
      dirListings.set(current, listing);
    }
    const match = listing.get(part.toLowerCase());
    if (!match) return null;
    current = path.join(current, match);
  }
  return existsSync(current) ? current : null;
}

function parseRgba(color: string): [number, number, number, number] {
  const match = /rgba\((\d+),(\d+),(\d+),([\d.]+)\)/.exec(color);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4])] : [255, 255, 255, 1];
}

function blendChannel(mode: string, src: number, color: number) {
  const s = src / 255;
  const c = color / 255;
  let out: number;
  switch (mode.toLowerCase()) {
    case "normal": out = c; break;
    case "multiply": out = s * c; break;
    case "add": out = Math.min(1, s + c); break;
    case "subtract": out = Math.max(0, s - c); break;
    case "darken": out = Math.min(s, c); break;
    case "lighten": out = Math.max(s, c); break;
    case "overlay": out = s < 0.5 ? 2 * s * c : 1 - 2 * (1 - s) * (1 - c); break;
    case "hardlight": out = c < 0.5 ? 2 * s * c : 1 - 2 * (1 - s) * (1 - c); break;
    default: out = 1 - (1 - s) * (1 - c); break; // Screen
  }
  return Math.round(out * 255);
}

/**
 * Loads images referenced by a theme: theme files (layer → layout → theme `images`),
 * `data:` URLs, and `asset:` keys supplied by the caller (logos, avatars, flags).
 */
export class RltImages implements ImageSizes {
  private cache = new Map<string, Loaded | null>();

  constructor(private assets: Map<string, Buffer> = new Map()) {}

  private key(ref: ImageRef) {
    return `${ref.ref}\u0000${ref.dirs.join("|")}`;
  }

  private async loadBuffer(ref: ImageRef): Promise<Buffer | null> {
    const value = ref.ref.trim();
    if (!value) return null;
    if (value.startsWith("data:")) {
      const comma = value.indexOf(",");
      if (comma < 0) return null;
      const meta = value.slice(5, comma);
      return meta.includes(";base64") ? Buffer.from(value.slice(comma + 1), "base64") : Buffer.from(decodeURIComponent(value.slice(comma + 1)));
    }
    if (value.startsWith("asset:")) return this.assets.get(value.slice(6)) ?? null;
    if (/^https?:/i.test(value)) return null; // remote images are resolved to assets before rendering
    const dirs = ref.dirs.filter((dir) => !dir.startsWith("fallback:"));
    for (const dir of dirs) {
      const file = findFile(dir, value.replace(/^\/+/, ""));
      if (file) return readFileSync(file);
    }
    const fallback = ref.dirs.find((dir) => dir.startsWith("fallback:"));
    if (fallback) return this.loadBuffer({ ref: fallback.slice(9), dirs });
    return null;
  }

  async preload(refs: ImageRef[]) {
    await Promise.all(refs.map(async (ref) => {
      const key = this.key(ref);
      if (this.cache.has(key)) return;
      this.cache.set(key, null);
      const buffer = await this.loadBuffer(ref);
      if (!buffer) return;
      try {
        const meta = await sharp(buffer, { limitInputPixels: false }).metadata();
        if (meta.width && meta.height) this.cache.set(key, { buffer, width: meta.width, height: meta.height });
      } catch {
        this.cache.set(key, null);
      }
    }));
  }

  size(ref: ImageRef) {
    const loaded = this.cache.get(this.key(ref));
    return loaded ? { width: loaded.width, height: loaded.height } : null;
  }

  /** Returns the image cut/scaled to the drawn rectangle as a PNG data URL plus its final rectangle. */
  async draw(ref: ImageRef, rect: { x: number; y: number; w: number; h: number }, fit: string, align: [string | null, string | null], colorize: Colorize | null, rotation = 0) {
    const loaded = this.cache.get(this.key(ref));
    if (!loaded || rect.w <= 0 || rect.h <= 0) return null;
    let { x, y, w, h } = rect;
    let pipeline = sharp(loaded.buffer, { limitInputPixels: false });
    const offset = (space: number, size: number, value: string | null) => value === "start" ? 0 : value === "end" ? space - size : (space - size) / 2;
    if (fit === "uniform" || fit === "contain") {
      const scale = Math.min(w / loaded.width, h / loaded.height);
      const dw = loaded.width * scale;
      const dh = loaded.height * scale;
      x += offset(w, dw, align[0]);
      y += offset(h, dh, align[1]);
      w = dw; h = dh;
      pipeline = pipeline.resize(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), { fit: "fill" });
    } else if (fit === "crop") {
      // Background layers: crop from the top-left corner, scale up only when the picture is smaller.
      const scale = Math.max(1, w / loaded.width, h / loaded.height);
      const cropW = Math.min(loaded.width, Math.ceil(w / scale));
      const cropH = Math.min(loaded.height, Math.ceil(h / scale));
      pipeline = pipeline.extract({ left: 0, top: 0, width: cropW, height: cropH }).resize(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), { fit: "fill" });
    } else if (fit === "cover") {
      pipeline = pipeline.resize(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), { fit: "cover" });
    } else if (fit === "none") {
      const cropW = Math.min(loaded.width, Math.round(w));
      const cropH = Math.min(loaded.height, Math.round(h));
      x += offset(w, cropW, align[0]);
      y += offset(h, cropH, align[1]);
      w = cropW; h = cropH;
      pipeline = pipeline.extract({ left: 0, top: 0, width: cropW, height: cropH });
    } else {
      pipeline = pipeline.resize(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), { fit: "fill" });
    }
    // Quarter turns (e.g. a down arrow made from an up arrow) are drawn in the same box.
    const quarter = ((Math.round(rotation / 90) % 4) + 4) % 4;
    if (quarter) pipeline = sharp(await pipeline.ensureAlpha().png().toBuffer()).rotate(quarter * 90);
    let png = await pipeline.ensureAlpha().png({ compressionLevel: 3 }).toBuffer();
    if (colorize) png = await this.colorize(png, colorize);
    return { href: `data:image/png;base64,${png.toString("base64")}`, x, y, w, h };
  }

  private async colorize(png: Buffer, options: Colorize) {
    const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const [r, g, b, a] = parseRgba(options.color);
    const mix = Math.max(0, Math.min(100, options.blend)) / 100 * a;
    let mask: Buffer | null = null;
    let alphaMask = false;
    if (options.image) {
      const loaded = this.cache.get(this.key(options.image));
      if (loaded) {
        mask = await sharp(loaded.buffer).resize(info.width, info.height, { fit: "fill" }).ensureAlpha().raw().toBuffer();
        // Masks drawn as dark shapes on transparency (fade-out gradients) work through their alpha,
        // light masks through their brightness – that is how the themes' masks render in RLT.
        let bright = 0;
        let opaque = 0;
        for (let i = 0; i < mask.length; i += 4) {
          if (mask[i + 3] < 128) continue;
          opaque++;
          if (0.299 * mask[i] + 0.587 * mask[i + 1] + 0.114 * mask[i + 2] > 128) bright++;
        }
        alphaMask = opaque > 0 && bright / opaque < 0.5;
      }
    }
    for (let i = 0; i < data.length; i += 4) {
      if (mask && options.imageMode?.toLowerCase() !== "alpha") {
        const value = alphaMask ? mask[i + 3] / 255 : (0.299 * mask[i] + 0.587 * mask[i + 1] + 0.114 * mask[i + 2]) / 255 * (mask[i + 3] / 255);
        data[i + 3] = Math.round(data[i + 3] * (1 - mix + mix * value));
        continue;
      }
      data[i] = Math.round(data[i] * (1 - mix) + blendChannel(options.mode, data[i], r) * mix);
      data[i + 1] = Math.round(data[i + 1] * (1 - mix) + blendChannel(options.mode, data[i + 1], g) * mix);
      data[i + 2] = Math.round(data[i + 2] * (1 - mix) + blendChannel(options.mode, data[i + 2], b) * mix);
    }
    return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png({ compressionLevel: 3 }).toBuffer();
  }
}
