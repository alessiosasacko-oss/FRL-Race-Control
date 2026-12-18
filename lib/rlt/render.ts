import sharp from "sharp";
import { Scope, type RenderContext } from "./blocks";
import { RltImages } from "./images";
import { arrange, buildNode, collectDrawOps, collectImageRefs, isBackgroundLayer, measure, type DrawOp, type LNode } from "./layout";
import { RltTextEngine } from "./text";
import { publicPropertyDefaults, type RltLayout, type RltTheme } from "./theme";

export type RltRenderInput = {
  theme: RltTheme;
  layout: RltLayout;
  /** Root data objects of the render type, e.g. { Session, Event, Season }. */
  data: Record<string, unknown>;
  /** Theme options that differ from the theme's defaults. */
  properties?: Record<string, unknown>;
  localizationId?: string | null;
  /** Images referenced as `asset:<key>` from the data (logos, avatars, flags). */
  assets?: Map<string, Buffer>;
  fallbackFontFile: string;
};

export type RltRenderResult = { png: Buffer; svg: string; width: number; height: number };

const escapeAttr = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const n = (value: number) => (Math.round(value * 100) / 100).toString();

function roundedRect(x: number, y: number, w: number, h: number, radius: [number, number, number, number]) {
  const limit = Math.min(w, h) / 2;
  const [tl, tr, br, bl] = radius.map((value) => Math.max(0, Math.min(limit, value)));
  return `M${n(x + tl)},${n(y)}H${n(x + w - tr)}${tr ? `A${n(tr)},${n(tr)} 0 0 1 ${n(x + w)},${n(y + tr)}` : ""}V${n(y + h - br)}${br ? `A${n(br)},${n(br)} 0 0 1 ${n(x + w - br)},${n(y + h)}` : ""}H${n(x + bl)}${bl ? `A${n(bl)},${n(bl)} 0 0 1 ${n(x)},${n(y + h - bl)}` : ""}V${n(y + tl)}${tl ? `A${n(tl)},${n(tl)} 0 0 1 ${n(x + tl)},${n(y)}` : ""}Z`;
}

async function paint(ops: DrawOp[], width: number, height: number, images: RltImages, text: RltTextEngine) {
  const parts: string[] = [];
  let clipId = 0;
  const clipIds = new Map<string, string>();
  const defs: string[] = [];
  for (const op of ops) {
    const start = parts.length;
    const opacity = op.opacity < 0.999 ? ` opacity="${n(op.opacity)}"` : "";
    if (op.kind === "rect") {
      const rounded = op.radius.some((value) => value > 0);
      parts.push(rounded
        ? `<path d="${roundedRect(op.x, op.y, op.w, op.h, op.radius)}" fill="${op.color}"${opacity}/>`
        : `<rect x="${n(op.x)}" y="${n(op.y)}" width="${n(op.w)}" height="${n(op.h)}" fill="${op.color}"${opacity}/>`);
    } else if (op.kind === "ellipse") {
      const stroke = op.stroke ? ` stroke="${op.stroke.color}" stroke-width="${n(op.stroke.thickness)}"` : "";
      parts.push(`<ellipse cx="${n(op.x + op.w / 2)}" cy="${n(op.y + op.h / 2)}" rx="${n(op.w / 2)}" ry="${n(op.h / 2)}" fill="${op.color ?? "none"}"${stroke}${opacity}/>`);
    } else if (op.kind === "image") {
      const drawn = await images.draw(op.image, op, op.fit, op.align, op.colorize, op.rotation ?? 0);
      if (!drawn) continue;
      const image = `<image href="${escapeAttr(drawn.href)}" x="${n(drawn.x)}" y="${n(drawn.y)}" width="${n(drawn.w)}" height="${n(drawn.h)}" preserveAspectRatio="none"${opacity}/>`;
      if (op.radius.some((value) => value > 0)) {
        const id = `rc${++clipId}`;
        parts.push(`<clipPath id="${id}"><path d="${roundedRect(op.x, op.y, op.w, op.h, op.radius)}"/></clipPath><g clip-path="url(#${id})">${image}</g>`);
      } else parts.push(image);
    } else if (op.kind === "text") {
      // Rotated text keeps its unrotated position for the glyphs; the group carries the rotation.
      const unrotatedX = op.transform && op.x0 !== undefined ? op.x0 : op.x;
      if (op.transform) parts.push(`<g transform="${op.transform}">`);
      for (const path of text.paths(op.font, op.size, op.text, unrotatedX, op.baseline)) {
        const transform = path.scaleX !== 1 ? `translate(${n(path.x)},${n(path.baseline)}) scale(${path.scaleX.toFixed(4)},1)` : `translate(${n(path.x)},${n(path.baseline)})`;
        const paint = path.outline > 0
          ? `fill="none" stroke="${op.color}" stroke-width="${n(path.outline / path.scaleX)}" stroke-linejoin="round"`
          : `fill="${op.color}"`;
        parts.push(`<path d="${path.d}" transform="${transform}" ${paint}${opacity}/>`);
      }
      if (op.transform) parts.push("</g>");
    }
    // Cut what overflows the owning block (only when it actually overflows).
    const clip = op.clip;
    if (clip && parts.length > start) {
      const slack = 0.5;
      const inside = op.x >= clip.x - slack && op.y >= clip.y - slack && op.x + op.w <= clip.x + clip.w + slack && op.y + op.h <= clip.y + clip.h + slack;
      if (!inside) {
        if (clip.w <= 0 || clip.h <= 0) { parts.length = start; continue; }
        const key = `${n(clip.x)},${n(clip.y)},${n(clip.w)},${n(clip.h)}`;
        let id = clipIds.get(key);
        if (!id) {
          id = `c${clipIds.size + 1}`;
          clipIds.set(key, id);
          defs.push(`<clipPath id="${id}"><rect x="${n(clip.x)}" y="${n(clip.y)}" width="${n(clip.w)}" height="${n(clip.h)}"/></clipPath>`);
        }
        const content = parts.splice(start).join("");
        parts.push(`<g clip-path="url(#${id})">${content}</g>`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs>${defs.join("")}</defs>${parts.join("")}</svg>`;
}

/** Background images without a size fill the picture; sized ones keep their size and are cropped. */
function markBackgroundImages(node: LNode, out: LNode[] = []) {
  if (node.kind === "image" && typeof node.width !== "number" && typeof node.height !== "number") { node.fillParent = true; out.push(node); }
  node.children.forEach((child) => markBackgroundImages(child, out));
  return out;
}

/** Renders one layout of an RLT theme with app data to a PNG. */
export async function renderRltLayout(input: RltRenderInput): Promise<RltRenderResult> {
  const { theme, layout } = input;
  const localization = (input.localizationId ? theme.localizations.get(input.localizationId) : null)
    ?? (theme.defaultLocalizationId ? theme.localizations.get(theme.defaultLocalizationId) : null) ?? null;
  const text = new RltTextEngine(theme, input.fallbackFontFile);
  const images = new RltImages(input.assets);
  const layers = layout.layers.map((layer) => {
    const resources = [layer.resources, layout.resources, theme.resources];
    const ctx: RenderContext = {
      globals: theme.globals,
      levelVars: resources.map((set) => set.vars),
      localizationVars: localization?.vars ?? {},
      publicProperties: { ...publicPropertyDefaults(theme), ...(input.properties ?? {}) },
      strings: localization?.strings ?? {},
      data: { LayoutInfo: { Name: layout.caption, RenderType: layout.renderType }, ...input.data },
      resources,
    };
    const dirs = resources.map((set) => set.imagesDir).filter((dir): dir is string => Boolean(dir));
    const root = buildNode(layer.root, new Scope(ctx), { text, dirs });
    return root;
  }).filter((root): root is LNode => root !== null);

  await images.preload(layers.flatMap((root) => collectImageRefs(root)));

  const background = new Set<LNode>();
  for (const root of layers) if (isBackgroundLayer(root)) background.add(root);
  const fills = new Map<LNode, LNode[]>();
  for (const root of background) fills.set(root, markBackgroundImages(root));
  for (const root of layers) measure(root, images);

  let width = 0;
  let height = 0;
  for (const root of layers) {
    if (background.has(root)) continue;
    width = Math.max(width, typeof root.width === "number" ? root.width + root.padding.l + root.padding.r : root.desiredW + root.margin.l + root.margin.r);
    height = Math.max(height, typeof root.height === "number" ? root.height + root.padding.t + root.padding.b : root.desiredH + root.margin.t + root.margin.b);
  }
  width = Math.max(1, Math.ceil(width));
  height = Math.max(1, Math.ceil(height));

  const ops: DrawOp[] = [];
  for (const root of layers) {
    arrange(root, 0, 0, width, height, { w: true, h: true });
    for (const image of fills.get(root) ?? []) {
      arrange(image, root.x + root.padding.l, root.y + root.padding.t, root.w - root.padding.l - root.padding.r, root.h - root.padding.t - root.padding.b);
    }
    collectDrawOps(root, images, ops);
  }
  const svg = await paint(ops, width, height, images, text);
  const png = await sharp(Buffer.from(svg), { limitInputPixels: false }).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
  return { png, svg, width, height };
}
