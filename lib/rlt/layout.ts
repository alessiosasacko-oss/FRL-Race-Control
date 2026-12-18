import { evaluate, evaluateText, isEmptyValue, toBool, toNumber, toText } from "./expressions";
import { deepClone, getOptions, getProp, isRecord, resolveBlock, Scope, setProp } from "./blocks";
import type { RawBlock } from "./theme";

/* ------------------------------------------------------------------ */
/* Services the layout needs from the outside world. */

export type TextMetrics = { width: number; ascent: number; descent: number; baseline: number };
export interface TextMeasurer {
  measure(fontName: string, size: number, text: string): TextMetrics;
}
export interface ImageSizes {
  /** Natural pixel size of an image reference, or null when it cannot be loaded. */
  size(ref: ImageRef): { width: number; height: number } | null;
}
/** A theme image path (relative to `images/` of the layer, layout or theme) or a data/asset reference. */
export type ImageRef = { ref: string; dirs: string[] };

export type Colorize = { color: string; blend: number; mode: string; image?: ImageRef | null; imageMode?: string };

/* ------------------------------------------------------------------ */
/* Layout tree */

type Box = { l: number; t: number; r: number; b: number };
type SizeSpec = number | "*" | "auto" | null;
type Align = "start" | "center" | "end" | null;

export type LNode = {
  kind: "panel" | "dock" | "text" | "image" | "shape" | "table" | "canvas";
  name: string;
  margin: Box; padding: Box;
  width: SizeSpec; height: SizeSpec;
  minW: number; maxW: number; minH: number; maxH: number;
  widthPercent: number | null; heightPercent: number | null;
  stretchW: boolean; stretchH: boolean;
  hAlign: Align; vAlign: Align;
  opacity: number;
  background: string | null;
  backgroundImage: ImageRef | null; backgroundFit: string; backgroundOpacity: number; backgroundColorize: Colorize | null;
  radius: [number, number, number, number];
  rotation: number;
  positionX: number; positionY: number;
  /** PositionZ: drawing order among siblings (lower is painted first, i.e. further back). */
  positionZ: number;
  children: LNode[];
  // panels
  vertical: boolean; spacing: number; reverse: boolean;
  // text
  text: string; font: string; fontSize: number; color: string; textAlign: Align;
  /** TextOptions.Rotation in degrees; drawn rotated, the layout keeps the unrotated size. */
  textRotation: number; textRotateAroundCenter: boolean;
  metrics: TextMetrics | null;
  // image
  image: ImageRef | null; imageAlign: [Align, Align]; imageColorize: Colorize | null; imageRotation: number;
  /** Sized in both directions without an alignment of its own: drawn stretched (gradients, bars). */
  imageStretch: boolean;
  /** Background-layer image: fills the final picture, cropped (or scaled up when smaller). */
  fillParent: boolean;
  // shape
  shape: string; fill: string | null; stroke: { color: string; thickness: number } | null;
  // table
  table: TableModel | null;
  // results
  desiredW: number; desiredH: number;
  x: number; y: number; w: number; h: number;
};

type TableModel = {
  header: Array<LNode | null> | null;
  rows: Array<Array<LNode | null>>;
  columnWidths: Array<number | null>;
  columnStretch: boolean[];
  rowHeight: number | null; headerHeight: number | null;
  rowSpacing: number; colSpacing: number;
  measuredCols: number[]; measuredRows: number[]; measuredHeader: number;
};

const ZERO: Box = { l: 0, t: 0, r: 0, b: 0 };

function parseBox(value: unknown): Box | null {
  if (value === undefined || value === null || value === "") return null;
  const parts = toText(value).split(",").map((part) => toNumber(part));
  if (parts.length === 1) return { l: parts[0], t: parts[0], r: parts[0], b: parts[0] };
  if (parts.length === 2) return { l: parts[0], t: parts[1], r: parts[0], b: parts[1] };
  if (parts.length >= 4) return { l: parts[0], t: parts[1], r: parts[2], b: parts[3] };
  return null;
}

function parseAlign(value: unknown): Align {
  const text = toText(value).toLowerCase();
  if (text === "left" || text === "top" || text === "start") return "start";
  if (text === "center") return "center";
  if (text === "right" || text === "bottom" || text === "end") return "end";
  return null;
}

/** Hex "#AARRGGBB", "RRGGBB" or "R, G, B[, A]" → CSS rgba(). */
export function parseColor(value: unknown): string | null {
  const text = toText(value).trim();
  if (!text) return null;
  if (text.includes(",")) {
    const parts = text.split(",").map((part) => Math.max(0, Math.min(255, Math.round(toNumber(part)))));
    if (parts.length < 3) return null;
    return `rgba(${parts[0]},${parts[1]},${parts[2]},${((parts[3] ?? 255) / 255).toFixed(3)})`;
  }
  const hex = text.replace(/^#/, "");
  if (/^[0-9a-f]{6}$/i.test(hex)) return `rgba(${parseInt(hex.slice(0, 2), 16)},${parseInt(hex.slice(2, 4), 16)},${parseInt(hex.slice(4, 6), 16)},1)`;
  if (/^[0-9a-f]{8}$/i.test(hex)) return `rgba(${parseInt(hex.slice(2, 4), 16)},${parseInt(hex.slice(4, 6), 16)},${parseInt(hex.slice(6, 8), 16)},${(parseInt(hex.slice(0, 2), 16) / 255).toFixed(3)})`;
  if (/^[0-9a-f]{3}$/i.test(hex)) return parseColor(hex.split("").map((c) => c + c).join(""));
  const named: Record<string, string> = { white: "FFFFFF", black: "000000", red: "FF0000", transparent: "00000000" };
  return named[text.toLowerCase()] ? parseColor(named[text.toLowerCase()]) : null;
}

function sizeSpec(value: unknown): SizeSpec {
  if (value === undefined || value === null || value === "") return null;
  const text = toText(value).trim().toLowerCase();
  if (text === "*") return "*";
  if (text === "auto") return "auto";
  const number = toNumber(text);
  return number > 0 ? number : null;
}

function prop(block: RawBlock, name: string, options: string[], scope: Scope): unknown {
  const direct = getProp(block, name);
  if (direct !== undefined) return evaluate(direct, scope);
  for (const option of options) {
    const value = getProp(getOptions(block, option), name);
    if (value !== undefined) return evaluate(value, scope);
  }
  return undefined;
}

function colorizeOptions(value: unknown, scope: Scope, dirs: string[]): Colorize | null {
  if (!isRecord(value)) return null;
  const enabled = getProp(value, "Enabled");
  if (enabled !== undefined && !toBool(evaluate(enabled, scope))) return null;
  const imageRef = getProp(value, "ColorImage");
  const color = parseColor(evaluate(getProp(value, "Color"), scope));
  const image = imageRef ? evaluateText(imageRef, scope) : "";
  if (!color && !image) return null;
  return {
    color: color ?? "rgba(255,255,255,1)",
    blend: getProp(value, "BlendPercentage") !== undefined ? toNumber(evaluate(getProp(value, "BlendPercentage"), scope)) : 100,
    mode: toText(evaluate(getProp(value, "ColorBlendingMode"), scope)) || "Screen",
    image: image ? { ref: image, dirs } : null,
    imageMode: toText(evaluate(getProp(value, "ColorImageMode"), scope)) || "Luminance",
  };
}

function baseNode(kind: LNode["kind"], block: RawBlock, scope: Scope, dirs: string[]): LNode {
  const box = (name: string) => parseBox(evaluate(getProp(block, name), scope));
  const margin = { ...(box("Margin") ?? ZERO) };
  const padding = { ...(box("Padding") ?? ZERO) };
  const side = (target: Box, prefix: string) => {
    for (const [key, field] of [["Left", "l"], ["Top", "t"], ["Right", "r"], ["Bottom", "b"]] as const) {
      const value = getProp(block, prefix + key);
      if (value !== undefined) target[field] = toNumber(evaluate(value, scope));
    }
  };
  side(margin, "Margin");
  side(padding, "Padding");
  const radiusRaw = getProp(block, "BorderRadius");
  const radiusParts = radiusRaw === undefined ? [0] : toText(evaluate(radiusRaw, scope)).split(",").map(toNumber);
  const radius: [number, number, number, number] = radiusParts.length >= 4
    ? [radiusParts[0], radiusParts[1], radiusParts[2], radiusParts[3]]
    : [radiusParts[0], radiusParts[0], radiusParts[0], radiusParts[0]];
  for (const [index, key] of ["BorderRadiusTL", "BorderRadiusTR", "BorderRadiusBR", "BorderRadiusBL"].entries()) {
    const value = getProp(block, key);
    if (value !== undefined) radius[index] = toNumber(evaluate(value, scope));
  }
  const number = (name: string, fallback: number) => {
    const value = getProp(block, name);
    return value === undefined ? fallback : toNumber(evaluate(value, scope));
  };
  const percent = (name: string) => {
    const value = getProp(block, name);
    return value === undefined ? null : toNumber(evaluate(value, scope));
  };
  const bgImage = getProp(block, "BackgroundImage");
  const bgImageText = bgImage === undefined ? "" : evaluateText(bgImage, scope);
  const fit = toText(evaluate(getProp(block, "BackgroundImageFitMode"), scope)) || (toBool(evaluate(getProp(block, "UseBackgroundCrop"), scope)) ? "Cover" : "Stretch");
  return {
    kind,
    name: toText(getProp(block, "Name")),
    margin, padding,
    width: sizeSpec(evaluate(getProp(block, "Width"), scope)),
    height: sizeSpec(evaluate(getProp(block, "Height"), scope)),
    minW: number("MinWidth", 0), maxW: number("MaxWidth", Infinity) || Infinity,
    minH: number("MinHeight", 0), maxH: number("MaxHeight", Infinity) || Infinity,
    widthPercent: percent("WidthPercent"), heightPercent: percent("HeightPercent"),
    stretchW: toBool(evaluate(getProp(block, "StretchWidth"), scope)),
    stretchH: toBool(evaluate(getProp(block, "StretchHeight"), scope)),
    hAlign: parseAlign(evaluate(getProp(block, "HorizontalAlignment"), scope)),
    vAlign: parseAlign(evaluate(getProp(block, "VerticalAlignment"), scope)),
    opacity: Math.max(0, Math.min(100, number("Opacity", 100))) / 100,
    background: parseColor(evaluate(getProp(block, "Background"), scope)),
    backgroundImage: bgImageText ? { ref: bgImageText, dirs } : null,
    backgroundFit: fit,
    backgroundOpacity: Math.max(0, Math.min(100, number("BackgroundImageOpacity", 100))) / 100,
    backgroundColorize: colorizeOptions(getProp(block, "ColorizeBackground"), scope, dirs),
    radius,
    rotation: 0,
    positionX: number("PositionX", 0), positionY: number("PositionY", 0), positionZ: number("PositionZ", 0),
    children: [],
    vertical: false, spacing: 0, reverse: false,
    text: "", font: "", fontSize: 0, color: "", textAlign: null, textRotation: 0, textRotateAroundCenter: false, metrics: null,
    image: null, imageAlign: [null, null], imageColorize: null, imageRotation: 0, imageStretch: false, fillParent: false,
    shape: "", fill: null, stroke: null,
    table: null,
    desiredW: 0, desiredH: 0, x: 0, y: 0, w: 0, h: 0,
  };
}

/* ------------------------------------------------------------------ */
/* Collections (ItemStack and Table share sorting and filtering). */

function memberValue(item: unknown, member: string): unknown {
  let current = item;
  for (const part of member.split(".")) {
    if (current === null || current === undefined || typeof current !== "object") return null;
    current = (current as Record<string, unknown>)[part];
  }
  return current ?? null;
}

function compareValues(a: unknown, b: unknown) {
  if (typeof a === "number" || typeof b === "number") return toNumber(a) - toNumber(b);
  return toText(a).localeCompare(toText(b));
}

function selectItems(options: RawBlock, scope: Scope, sourceKey: string): unknown[] {
  const source = evaluate(getProp(options, sourceKey) ?? getProp(options, sourceKey === "ItemSource" ? "ItemsSource" : "ItemSource"), scope);
  let items: unknown[] = Array.isArray(source) ? [...source] : [];
  const text = (name: string) => {
    const value = getProp(options, name);
    return value === undefined ? null : evaluateText(value, scope);
  };
  const num = (name: string) => {
    const value = getProp(options, name);
    return value === undefined ? null : toNumber(evaluate(value, scope));
  };
  const filter = text("FilterMember");
  if (filter) {
    const expected = (text("FilterMemberValue") ?? "").toLowerCase();
    items = items.filter((item) => toText(memberValue(item, filter)).toLowerCase() === expected);
  }
  const sorts: Array<[string, boolean]> = [];
  const sortMember = text("SortMember");
  if (sortMember) sorts.push([sortMember, false]);
  for (const suffix of ["", "2", "3"]) {
    const asc = text(`OrderBy${suffix}`);
    if (asc) sorts.push([asc, false]);
    const desc = text(`OrderByDescending${suffix}`);
    if (desc) sorts.push([desc, true]);
  }
  if (sorts.length) {
    items = items.map((item, index) => ({ item, index })).sort((a, b) => {
      for (const [member, descending] of sorts) {
        const result = compareValues(memberValue(a.item, member), memberValue(b.item, member));
        if (result) return descending ? -result : result;
      }
      return a.index - b.index;
    }).map((entry) => entry.item);
  }
  const exclude = text("ExcludeFilterMember");
  if (exclude) {
    const hasValue = getProp(options, "ExcludeFilterMemberValue") !== undefined;
    const value = (text("ExcludeFilterMemberValue") ?? "").toLowerCase();
    items = items.filter((item) => {
      const current = memberValue(item, exclude);
      return hasValue ? toText(current).toLowerCase() !== value : !isEmptyValue(current);
    });
  }
  const distinct = text("DistinctMember");
  if (distinct) {
    const seen = new Set<string>();
    items = items.filter((item) => {
      const key = toText(memberValue(item, distinct)).toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  if (toBool(evaluate(getProp(options, "Reverse"), scope))) items.reverse();
  const take = num("TakeItemIndex");
  if (take !== null) items = take >= 0 && take < items.length ? [items[take]] : [];
  const start = num("IndexStart");
  const end = num("IndexEnd");
  if (start !== null || end !== null) items = items.slice(Math.max(0, start ?? 0), end !== null ? end + 1 : undefined);
  const first = num("TakeItemsFirst");
  if (first !== null) items = items.slice(0, Math.max(0, first));
  const last = num("TakeItemsLast");
  if (last !== null) items = items.slice(Math.max(0, items.length - last));
  const part = text("CollectionPart");
  if (part && /^\d+\/\d+$/.test(part)) {
    const [index, count] = part.split("/").map(Number);
    const size = Math.ceil(items.length / Math.max(1, count));
    items = items.slice((index - 1) * size, index * size);
  }
  const limit = num("Limit");
  if (limit !== null && limit >= 0) items = items.slice(0, limit);
  return items;
}

/* ------------------------------------------------------------------ */
/* Build */

export type BuildContext = { text: TextMeasurer; dirs: string[] };

function itemRoots(scope: Scope, item: unknown, index: number, extra: Record<string, unknown> = {}) {
  const parent = scope.root("Item");
  const parentIndex = scope.root("ItemIndex");
  return {
    Item: item, ItemIndex: index,
    ...(parent.found ? { ParentItem: parent.value, ParentItemIndex: parentIndex.value } : {}),
    ...extra,
  };
}

export function buildNode(raw: unknown, scope: Scope, build: BuildContext): LNode | null {
  if (!isRecord(raw)) return null;
  const resolved = resolveBlock(raw, scope);
  if (!resolved) return null;
  const { block, type } = resolved;
  const s = resolved.scope;
  const dirs = build.dirs;
  switch (type) {
    case "text": {
      const node = baseNode("text", block, s, dirs);
      const source = getProp(block, "Source") ?? getProp(block, "Text") ?? getProp(getOptions(block, "TextOptions"), "Text");
      node.text = evaluateText(source, s);
      node.font = toText(prop(block, "FontName", ["TextOptions"], s)) || toText(s.variable("FontNameDefault").value);
      const size = prop(block, "FontSize", ["TextOptions"], s);
      node.fontSize = size === undefined || toText(size) === "" ? toNumber(s.variable("FontSizeDefault").value) || 30 : toNumber(size);
      node.color = parseColor(prop(block, "Foreground", ["TextOptions"], s)) ?? parseColor(s.variable("ForegroundDefault").value) ?? "rgba(255,255,255,1)";
      const textOptions = getOptions(block, "TextOptions");
      node.textAlign = parseAlign(evaluate(getProp(textOptions, "TextAlignment") ?? getProp(textOptions, "HorizontalAlignment"), s));
      node.textRotation = toNumber(evaluate(getProp(textOptions, "Rotation"), s)) || 0;
      node.textRotateAroundCenter = toBool(evaluate(getProp(textOptions, "RotateAroundCenter"), s));
      node.metrics = build.text.measure(node.font, node.fontSize, node.text);
      return node;
    }
    case "image": {
      const node = baseNode("image", block, s, dirs);
      const options = getOptions(block, "ImageOptions");
      const source = getProp(block, "Source") ?? getProp(options, "Path");
      const value = evaluate(source, s);
      const fallback = getProp(options, "DefaultPath");
      const ref = toText(value) || (fallback !== undefined ? evaluateText(fallback, s) : "");
      node.image = ref ? { ref, dirs } : null;
      const fallbackRef = fallback !== undefined ? evaluateText(fallback, s) : "";
      if (fallbackRef && node.image) node.image = { ref, dirs: [...dirs, `fallback:${fallbackRef}`] };
      node.imageAlign = [parseAlign(evaluate(getProp(options, "HorizontalAlignment"), s)), parseAlign(evaluate(getProp(options, "VerticalAlignment"), s))];
      // RLT stretches an image given both a width and a height (the theme's gradients and bars rely on
      // it); logos and flags that bring their own alignment keep their proportions.
      node.imageStretch = typeof node.width === "number" && typeof node.height === "number" && !node.imageAlign[0] && !node.imageAlign[1];
      node.imageColorize = colorizeOptions(getProp(block, "Colorize"), s, dirs);
      node.imageRotation = toNumber(evaluate(getProp(options, "Rotation"), s));
      return node;
    }
    case "shape": {
      const node = baseNode("shape", block, s, dirs);
      const options = getOptions(block, "ShapeOptions") ?? {};
      node.shape = toText(evaluate(getProp(options, "ShapeType"), s)).toLowerCase() || "rectangle";
      node.fill = parseColor(evaluate(getProp(options, "Fill"), s));
      const stroke = getOptions(options, "Stroke");
      if (stroke) node.stroke = { color: parseColor(evaluate(getProp(stroke, "Color"), s)) ?? "rgba(255,255,255,1)", thickness: toNumber(evaluate(getProp(stroke, "Thickness"), s)) || 1 };
      return node;
    }
    case "stack": case "dock": case "itemstack": case "canvas": case "grid": {
      const node = baseNode(type === "dock" ? "dock" : type === "canvas" ? "canvas" : "panel", block, s, dirs);
      const orientation = toText(prop(block, "Orientation", ["PanelOptions"], s)).toLowerCase();
      // RLT stacks and docks run horizontally unless told otherwise.
      node.vertical = orientation === "vertical";
      node.spacing = toNumber(prop(block, "Spacing", ["PanelOptions"], s));
      const direction = toText(prop(block, node.vertical ? "VerticalDirection" : "HorizontalDirection", ["PanelOptions"], s)).toLowerCase();
      node.reverse = direction === "righttoleft" || direction === "bottomtotop";
      const itemOptions = getOptions(block, "ItemStackOptions");
      if (type === "itemstack" || (type === "canvas" && itemOptions)) {
        if (type === "canvas") for (const child of arrayOf(getProp(block, "Items"))) pushChild(node, buildNode(child, s, build));
        const template = getProp(itemOptions ?? {}, "ItemTemplate");
        const items = itemOptions ? selectItems(itemOptions, s, "ItemSource") : [];
        items.forEach((item, index) => pushChild(node, buildNode(deepClone(template), s.child({ roots: itemRoots(s, item, index) }), build)));
      } else {
        for (const child of arrayOf(getProp(block, "Items"))) pushChild(node, buildNode(child, s, build));
      }
      return node;
    }
    case "table": {
      const node = baseNode("table", block, s, dirs);
      node.table = buildTable(block, s, build);
      return node;
    }
    default:
      return null;
  }
}

function arrayOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
function pushChild(node: LNode, child: LNode | null) {
  if (child) node.children.push(child);
}

function replaceHeaderText(template: unknown, header: string): unknown {
  if (!isRecord(template)) return template;
  const copy = deepClone(template);
  const visit = (block: RawBlock) => {
    if (String(getProp(block, "BlockType") ?? "").toLowerCase() === "text") setProp(block, "Source", header);
    for (const child of arrayOf(getProp(block, "Items"))) if (isRecord(child)) visit(child);
  };
  visit(copy);
  return copy;
}

type VirtualColumn = { def: RawBlock; multi: { index: number; header: unknown } | null };

function sliceRange(items: unknown[], def: RawBlock, scope: Scope, prefix: string) {
  const num = (name: string) => {
    const value = getProp(def, prefix + name);
    return value === undefined ? null : toNumber(evaluate(value, scope));
  };
  const start = num("IndexStart");
  const end = num("IndexEnd");
  let out = items.slice(Math.max(0, start ?? 0), end !== null ? end + 1 : undefined);
  const limit = num("Limit");
  if (limit !== null && limit >= 0) out = out.slice(0, limit);
  return { items: out, offset: Math.max(0, start ?? 0) };
}

/**
 * Tables: one row per item, one cell per column. A column with
 * MultiColumnHeadersSource expands into one column per header item (e.g. one per
 * event); its cells take `Item` from MultiColumnItemsSource of the row.
 */
function buildTable(block: RawBlock, scope: Scope, build: BuildContext): TableModel {
  const options = getOptions(block, "TableOptions") ?? {};
  const items = selectItems(options, scope, "ItemsSource");
  const defs = arrayOf(getProp(options, "Columns")).filter(isRecord).filter((column) => {
    const renderIf = getProp(column, "RenderIf");
    return renderIf === undefined || toBool(evaluate(renderIf, scope));
  });
  const columns: VirtualColumn[] = [];
  for (const def of defs) {
    const headers = getProp(def, "MultiColumnHeadersSource");
    if (headers === undefined) { columns.push({ def, multi: null }); continue; }
    const list = evaluate(headers, scope);
    const range = sliceRange(Array.isArray(list) ? list : [], def, scope, "MultiColumn");
    range.items.forEach((header, index) => columns.push({ def, multi: { index: range.offset + index, header } }));
  }
  const num = (name: string) => {
    const value = getProp(options, name);
    return value === undefined ? null : toNumber(evaluate(value, scope));
  };
  const rows = items.map((item, rowIndex) => {
    const rowScope = scope.child({ roots: itemRoots(scope, item, rowIndex) });
    return columns.map((column, columnIndex) => {
      if (!column.multi) {
        return buildNode(deepClone(getProp(column.def, "Template")), scope.child({ roots: itemRoots(scope, item, rowIndex, { ColumnIndex: columnIndex }) }), build);
      }
      const source = evaluate(getProp(column.def, "MultiColumnItemsSource"), rowScope);
      const cellItem = Array.isArray(source) ? source[column.multi.index] ?? null : null;
      const roots = { Item: cellItem, ItemIndex: column.multi.index, ParentItem: item, ParentItemIndex: rowIndex, ColumnIndex: columnIndex };
      return buildNode(deepClone(getProp(column.def, "Template")), scope.child({ roots }), build);
    });
  });
  const headerTemplate = getProp(options, "HeaderTemplate");
  const hasHeader = headerTemplate !== undefined || columns.some((column) => column.multi && getProp(column.def, "MultiColumnHeaderTemplate") !== undefined);
  let header: Array<LNode | null> | null = hasHeader
    ? columns.map((column, columnIndex) => {
      if (column.multi) {
        const template = getProp(column.def, "MultiColumnHeaderTemplate");
        return template === undefined ? null : buildNode(deepClone(template), scope.child({ roots: { Item: column.multi.header, ItemIndex: column.multi.index, ColumnIndex: columnIndex } }), build);
      }
      return headerTemplate === undefined ? null : buildNode(replaceHeaderText(headerTemplate, toText(getProp(column.def, "Header"))), scope.child({ roots: { ColumnIndex: columnIndex } }), build);
    })
    : null;
  // A column whose template renders for no row disappears with its header.
  const visible = columns.map((_, index) => !rows.length || rows.some((row) => row[index] !== null));
  const keep = <T,>(list: T[]) => list.filter((_, index) => visible[index]);
  if (header) header = keep(header);
  return {
    header,
    rows: rows.map(keep),
    columnWidths: keep(columns.map((column) => {
      const width = getProp(column.def, "Width");
      return width === undefined ? null : toNumber(evaluate(width, scope)) || null;
    })),
    columnStretch: keep(columns.map((column) => toBool(evaluate(getProp(column.def, "WidthStretch"), scope)))),
    rowHeight: num("RowHeight"), headerHeight: num("HeaderHeight"),
    rowSpacing: num("RowSpacing") ?? 0, colSpacing: num("ColSpacing") ?? 0,
    measuredCols: [], measuredRows: [], measuredHeader: 0,
  };
}

/* ------------------------------------------------------------------ */
/* Measure (content-box sizes: Width/Height exclude padding, like RLT). */

const outerW = (node: LNode) => node.desiredW + node.margin.l + node.margin.r;
const outerH = (node: LNode) => node.desiredH + node.margin.t + node.margin.b;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function measure(node: LNode, images: ImageSizes): void {
  for (const child of node.children) measure(child, images);
  let contentW = 0;
  let contentH = 0;
  switch (node.kind) {
    case "text":
      contentW = node.metrics?.width ?? 0;
      contentH = (node.metrics?.ascent ?? 0) + (node.metrics?.descent ?? 0);
      break;
    case "image": {
      const natural = node.image ? images.size(node.image) : null;
      const w = typeof node.width === "number" ? node.width : null;
      const h = typeof node.height === "number" ? node.height : null;
      const ratio = natural && natural.height ? natural.width / natural.height : 1;
      if (node.fillParent) break;
      if (w !== null && h !== null) { contentW = w; contentH = h; }
      else if (h !== null) { contentH = h; contentW = natural ? h * ratio : 0; }
      else if (w !== null) { contentW = w; contentH = natural ? w / ratio : 0; }
      else if (natural) { contentW = natural.width; contentH = natural.height; }
      break;
    }
    case "panel": case "dock": {
      const visible = node.children;
      const along = visible.reduce((sum, child) => sum + (node.vertical ? outerH(child) : outerW(child)), 0) + Math.max(0, visible.length - 1) * node.spacing;
      const across = visible.reduce((max, child) => Math.max(max, node.vertical ? outerW(child) : outerH(child)), 0);
      contentW = node.vertical ? across : along;
      contentH = node.vertical ? along : across;
      break;
    }
    case "canvas":
      for (const child of node.children) {
        contentW = Math.max(contentW, child.positionX + outerW(child));
        contentH = Math.max(contentH, child.positionY + outerH(child));
      }
      break;
    case "table": {
      const table = node.table!;
      const columnCount = Math.max(table.header?.length ?? 0, ...table.rows.map((row) => row.length), 0);
      const cells = [...(table.header ? [table.header] : []), ...table.rows];
      for (const row of cells) for (const cell of row) if (cell) measure(cell, images);
      table.measuredCols = Array.from({ length: columnCount }, (_, index) => table.columnWidths[index]
        ?? cells.reduce((max, row) => Math.max(max, row[index] ? outerW(row[index]!) : 0), 0));
      table.measuredHeader = table.header ? table.headerHeight ?? table.header.reduce((max, cell) => Math.max(max, cell ? outerH(cell) : 0), 0) : 0;
      table.measuredRows = table.rows.map((row) => table.rowHeight ?? row.reduce((max, cell) => Math.max(max, cell ? outerH(cell) : 0), 0));
      contentW = table.measuredCols.reduce((sum, width) => sum + width, 0) + Math.max(0, columnCount - 1) * table.colSpacing;
      const rowCount = table.measuredRows.length + (table.header ? 1 : 0);
      contentH = table.measuredHeader + table.measuredRows.reduce((sum, height) => sum + height, 0) + Math.max(0, rowCount - 1) * table.rowSpacing;
      break;
    }
    case "shape":
      break;
  }
  const fixedW = typeof node.width === "number" ? node.width : null;
  const fixedH = typeof node.height === "number" ? node.height : null;
  node.desiredW = clamp(fixedW ?? contentW, node.minW, node.maxW) + node.padding.l + node.padding.r;
  node.desiredH = clamp(fixedH ?? contentH, node.minH, node.maxH) + node.padding.t + node.padding.b;
}

/* ------------------------------------------------------------------ */
/* Arrange */

function place(start: number, available: number, size: number, align: Align) {
  if (!Number.isFinite(available)) return start;
  if (align === "center") return start + (available - size) / 2;
  if (align === "end") return start + available - size;
  return start;
}

/**
 * Positions a node inside its slot (the outer area including margins). `fill` lets
 * a parent force stretching along one axis (docks fill their orientation).
 */
export function arrange(node: LNode, slotX: number, slotY: number, slotW: number, slotH: number, fill: { w?: boolean; h?: boolean } = {}): void {
  const availW = slotW - node.margin.l - node.margin.r;
  const availH = slotH - node.margin.t - node.margin.b;
  let w = node.desiredW;
  let h = node.desiredH;
  if (Number.isFinite(availW)) {
    if (fill.w) w = Math.max(w, availW);
    else if (node.widthPercent !== null && node.widthPercent > 0) w = availW * Math.min(100, node.widthPercent) / 100;
    else if (node.width === "*" || node.stretchW || fill.w || node.fillParent || (node.kind === "dock" && !node.vertical)) w = Math.max(w, availW);
  }
  if (Number.isFinite(availH)) {
    if (fill.h) h = Math.max(h, availH);
    else if (node.heightPercent !== null && node.heightPercent > 0) h = availH * Math.min(100, node.heightPercent) / 100;
    else if (node.height === "*" || node.stretchH || fill.h || node.fillParent || (node.kind === "dock" && node.vertical)) h = Math.max(h, availH);
  }
  node.w = w;
  node.h = h;
  node.x = place(slotX + node.margin.l, availW, w, node.hAlign);
  node.y = place(slotY + node.margin.t, availH, h, node.vAlign);
  const cx = node.x + node.padding.l;
  const cy = node.y + node.padding.t;
  const cw = w - node.padding.l - node.padding.r;
  const ch = h - node.padding.t - node.padding.b;
  switch (node.kind) {
    case "panel": arrangeStack(node, cx, cy, cw, ch); break;
    case "dock": arrangeDock(node, cx, cy, cw, ch); break;
    case "canvas":
      for (const child of node.children) arrange(child, cx + child.positionX, cy + child.positionY, outerW(child), outerH(child));
      break;
    case "table": arrangeTable(node, cx, cy, cw); break;
    default: break;
  }
}

function stretchesAlong(child: LNode, vertical: boolean) {
  return vertical
    ? child.height === "*" || child.stretchH || (child.heightPercent !== null && child.heightPercent > 0)
    : child.width === "*" || child.stretchW || (child.widthPercent !== null && child.widthPercent > 0);
}

/**
 * Stacks place children one after another. Children that stretch along the stack
 * (Width="*", StretchWidth, WidthPercent) share the space the others leave free.
 */
function arrangeStack(node: LNode, x: number, y: number, w: number, h: number) {
  const children = node.reverse ? [...node.children].reverse() : node.children;
  const vertical = node.vertical;
  const total = vertical ? h : w;
  const sizes = children.map((child) => vertical ? outerH(child) : outerW(child));
  const stretchers = children.map((child) => stretchesAlong(child, vertical));
  if (Number.isFinite(total) && stretchers.some(Boolean)) {
    const fixed = sizes.reduce((sum, size, index) => sum + (stretchers[index] ? 0 : size), 0) + Math.max(0, children.length - 1) * node.spacing;
    const free = Math.max(0, total - fixed);
    const weights = children.map((child, index) => !stretchers[index] ? 0 : (vertical ? child.heightPercent : child.widthPercent) || 100);
    const weightSum = weights.reduce((sum, weight) => sum + weight, 0) || 1;
    children.forEach((child, index) => {
      if (stretchers[index]) sizes[index] = Math.max(sizes[index], free * weights[index] / weightSum);
    });
  }
  let cursor = vertical ? y : x;
  children.forEach((child, index) => {
    const size = sizes[index];
    const fill = stretchers[index] ? (vertical ? { h: true } : { w: true }) : {};
    if (vertical) arrange(child, x, cursor, w, size, fill);
    else arrange(child, cursor, y, size, h, fill);
    cursor += size + node.spacing;
  });
}

/** Dock: children aligned to the end of the orientation dock there, one centred child takes the middle. */
function arrangeDock(node: LNode, x: number, y: number, w: number, h: number) {
  const vertical = node.vertical;
  let start = vertical ? y : x;
  let end = vertical ? y + h : x + w;
  const centred: LNode[] = [];
  const alignOf = (child: LNode) => vertical ? child.vAlign : child.hAlign;
  for (const child of node.children) {
    const align = alignOf(child);
    if (align === "center") { centred.push(child); continue; }
    const size = vertical ? outerH(child) : outerW(child);
    if (align === "end") {
      end -= size;
      if (vertical) arrange(child, x, end, w, size, {}); else arrange(child, end, y, size, h, {});
      end -= node.spacing;
    } else {
      if (vertical) arrange(child, x, start, w, size); else arrange(child, start, y, size, h);
      start += size + node.spacing;
    }
  }
  for (const child of centred) {
    if (vertical) arrange(child, x, start, w, Math.max(0, end - start)); else arrange(child, start, y, Math.max(0, end - start), h);
  }
  // Docked children were placed with an exact slot; alignment along the axis is already used for docking.
  for (const child of node.children) {
    if (alignOf(child) === "end") {
      if (vertical) child.y = Math.min(child.y, y + h - child.h - child.margin.b);
      else child.x = Math.min(child.x, x + w - child.w - child.margin.r);
    }
  }
}

function arrangeTable(node: LNode, x: number, y: number, w: number) {
  const table = node.table!;
  const widths = [...table.measuredCols];
  const stretchIndex = table.columnStretch.findIndex(Boolean);
  if (stretchIndex >= 0) {
    const used = widths.reduce((sum, width) => sum + width, 0) + Math.max(0, widths.length - 1) * table.colSpacing;
    if (w > used) widths[stretchIndex] += w - used;
  }
  let cursorY = y;
  const placeRow = (row: Array<LNode | null>, height: number) => {
    let cursorX = x;
    row.forEach((cell, index) => {
      // Cells fill their column and row, so row highlights form one continuous band.
      if (cell) arrange(cell, cursorX, cursorY, widths[index] ?? 0, height, { w: true, h: true });
      cursorX += (widths[index] ?? 0) + table.colSpacing;
    });
    cursorY += height + table.rowSpacing;
  };
  if (table.header) placeRow(table.header, table.measuredHeader);
  table.rows.forEach((row, index) => placeRow(row, table.measuredRows[index]));
}

/* ------------------------------------------------------------------ */
/* Draw list */

export type Rect = { x: number; y: number; w: number; h: number };
export type DrawOp =
  | { kind: "rect"; x: number; y: number; w: number; h: number; color: string; radius: [number, number, number, number]; opacity: number; clip: Rect | null }
  | { kind: "ellipse"; x: number; y: number; w: number; h: number; color: string | null; stroke: { color: string; thickness: number } | null; opacity: number; clip: Rect | null }
  | { kind: "image"; x: number; y: number; w: number; h: number; image: ImageRef; fit: string; align: [Align, Align]; colorize: Colorize | null; opacity: number; radius: [number, number, number, number]; clip: Rect | null; rotation?: number }
  | { kind: "text"; x: number; y: number; w: number; h: number; baseline: number; text: string; font: string; size: number; color: string; opacity: number; clip: Rect | null;
      /** SVG transform for rotated text; x/y/w/h then hold the rotated bounds and x0 the unrotated x. */
      transform?: string; x0?: number };

function intersect(a: Rect | null, b: Rect): Rect {
  if (!a) return b;
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) };
}

/**
 * RLT draws every block onto its own surface, so content that overflows a block
 * (negative padding, oversized avatars) is cut at the block's edges. Every draw
 * operation therefore carries the intersection of its ancestors' boxes.
 */
/**
 * Rotated text: around the box centre with RotateAroundCenter, otherwise the rotated text is
 * placed at the top-left of its unrotated box (the layout itself does not change).
 */
function rotatedText(x: number, y: number, w: number, h: number, degrees: number, aroundCenter: boolean) {
  const angle = (degrees * Math.PI) / 180;
  const pivotX = aroundCenter ? x + w / 2 : x;
  const pivotY = aroundCenter ? y + h / 2 : y;
  const corners = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([px, py]) => [
    pivotX + (px - pivotX) * Math.cos(angle) - (py - pivotY) * Math.sin(angle),
    pivotY + (px - pivotX) * Math.sin(angle) + (py - pivotY) * Math.cos(angle),
  ]);
  const minX = Math.min(...corners.map((c) => c[0])), maxX = Math.max(...corners.map((c) => c[0]));
  const minY = Math.min(...corners.map((c) => c[1])), maxY = Math.max(...corners.map((c) => c[1]));
  const dx = aroundCenter ? 0 : x - minX;
  const dy = aroundCenter ? 0 : y - minY;
  const r = (value: number) => Math.round(value * 100) / 100;
  return {
    transform: `translate(${r(dx)},${r(dy)}) rotate(${r(degrees)},${r(pivotX)},${r(pivotY)})`,
    x0: x, x: minX + dx, y: minY + dy, w: maxX - minX, h: maxY - minY,
  };
}

export function collectDrawOps(node: LNode, images: ImageSizes, out: DrawOp[] = [], inherited = 1, parentClip: Rect | null = null): DrawOp[] {
  const opacity = inherited * node.opacity;
  if (opacity <= 0.001) return out;
  const box = { x: node.x, y: node.y, w: node.w, h: node.h };
  // Negative padding enlarges the drawing surface beyond the box (avatars that overlap neighbours).
  const left = Math.min(node.x, node.x + node.padding.l);
  const top = Math.min(node.y, node.y + node.padding.t);
  const right = Math.max(node.x + node.w, node.x + node.w - node.padding.r);
  const bottom = Math.max(node.y + node.h, node.y + node.h - node.padding.b);
  const clip = intersect(parentClip, { x: left, y: top, w: right - left, h: bottom - top });
  if (node.background && node.w > 0 && node.h > 0) out.push({ kind: "rect", ...box, color: node.background, radius: node.radius, opacity, clip: parentClip });
  if (!node.backgroundImage && node.backgroundColorize && !node.backgroundColorize.image && node.w > 0 && node.h > 0) {
    // Colorising a block without a background image paints its surface (e.g. the P1–P3 row highlights).
    out.push({ kind: "rect", ...box, color: node.backgroundColorize.color, radius: node.radius, opacity: opacity * Math.max(0, Math.min(100, node.backgroundColorize.blend)) / 100, clip: parentClip });
  }
  if (node.backgroundImage && node.w > 0 && node.h > 0) {
    out.push({ kind: "image", ...box, image: node.backgroundImage, fit: node.backgroundFit.toLowerCase(), align: [node.hAlign, node.vAlign], colorize: node.backgroundColorize, opacity: opacity * node.backgroundOpacity, radius: node.radius, clip: parentClip });
  }
  const cx = node.x + node.padding.l;
  const cy = node.y + node.padding.t;
  const cw = node.w - node.padding.l - node.padding.r;
  const ch = node.h - node.padding.t - node.padding.b;
  switch (node.kind) {
    case "text": {
      if (!node.text || !node.metrics) break;
      const textW = node.metrics.width;
      const align = node.textAlign ?? node.hAlign;
      const x = align === "center" ? cx + (cw - textW) / 2 : align === "end" ? cx + cw - textW : cx;
      const lineH = node.metrics.ascent + node.metrics.descent;
      const top = node.vAlign === "center" ? cy + (ch - lineH) / 2 : node.vAlign === "end" ? cy + ch - lineH : cy;
      const op: DrawOp = { kind: "text", x, y: top, w: textW, h: lineH, baseline: top + node.metrics.baseline, text: node.text, font: node.font, size: node.fontSize, color: node.color, opacity, clip };
      // Rotated text leaves its own box, so only the parent's clip applies.
      if (node.textRotation % 360 !== 0) Object.assign(op, rotatedText(x, top, textW, lineH, node.textRotation, node.textRotateAroundCenter), { clip: parentClip });
      out.push(op);
      break;
    }
    case "image": {
      if (!node.image || cw <= 0 || ch <= 0) break;
      const natural = images.size(node.image);
      if (!natural) break;
      out.push({ kind: "image", x: cx, y: cy, w: cw, h: ch, image: node.image, fit: node.fillParent ? "crop" : node.imageStretch ? "stretch" : "uniform", align: [node.imageAlign[0] ?? "center", node.imageAlign[1] ?? "center"], colorize: node.imageColorize, opacity, radius: node.radius, clip, rotation: node.imageRotation });
      break;
    }
    case "shape": {
      if (node.shape === "ellipse") out.push({ kind: "ellipse", x: cx, y: cy, w: cw, h: ch, color: node.fill, stroke: node.stroke, opacity, clip });
      else if (node.fill) out.push({ kind: "rect", x: cx, y: cy, w: cw, h: ch, color: node.fill, radius: node.radius, opacity, clip });
      break;
    }
    case "table": {
      const table = node.table!;
      for (const row of [...(table.header ? [table.header] : []), ...table.rows]) for (const cell of row) if (cell) collectDrawOps(cell, images, out, opacity, clip);
      break;
    }
    default: break;
  }
  // Siblings are painted by PositionZ (stable): the theme puts e.g. the surname behind the signature.
  const ordered = node.children.some((child) => child.positionZ !== 0)
    ? node.children.map((child, index) => ({ child, index })).sort((a, b) => a.child.positionZ - b.child.positionZ || a.index - b.index).map((entry) => entry.child)
    : node.children;
  for (const child of ordered) collectDrawOps(child, images, out, opacity, clip);
  return out;
}

/** Visits every image reference so sizes can be loaded before measuring. */
export function collectImageRefs(node: LNode, out: ImageRef[] = []): ImageRef[] {
  if (node.image) out.push(node.image);
  if (node.backgroundImage) out.push(node.backgroundImage);
  if (node.backgroundColorize?.image) out.push(node.backgroundColorize.image);
  if (node.imageColorize?.image) out.push(node.imageColorize.image);
  for (const child of node.children) collectImageRefs(child, out);
  if (node.table) for (const row of [...(node.table.header ? [node.table.header] : []), ...node.table.rows]) for (const cell of row) if (cell) collectImageRefs(cell, out);
  return out;
}

/** True when a layer only paints background images (its size follows the other layers). */
export function isBackgroundLayer(node: LNode): boolean {
  const leaves: LNode[] = [];
  const visit = (current: LNode) => {
    if (current.kind === "image" || current.kind === "text" || current.kind === "table" || current.kind === "shape") leaves.push(current);
    current.children.forEach(visit);
  };
  visit(node);
  return leaves.length > 0 && leaves.every((leaf) => leaf.kind === "image");
}
