import { leagueAccentColor, leagueShortLabel } from "@/lib/championship/league-colors";
import { outlineGraphicText, type GraphicFontRole } from "../fonts";
import { escapeXml, image, safeColor } from "./primitives";
import type { GraphicDriver, GraphicRow, ResultGraphicRenderData } from "./types";

/* ------------------------------------------------------------------ */
/* Palette & colour helpers                                            */
/* ------------------------------------------------------------------ */

export const broadcast = {
  background: "#050507", surface: "#0B0B10", white: "#F7F7FA", muted: "#8D8E9C",
  faint: "#2A2B33", green: "#3BD16F", red: "#FF4D4D", purple: "#B36BFF", gold: "#FFC531",
  silver: "#D5D8E0", bronze: "#E58A3A", blue: "#5AA9FF",
} as const;

function rgb(hex: string) {
  const value = safeColor(hex).slice(1);
  return [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16)) as [number, number, number];
}
function toHex([r, g, b]: number[]) {
  return `#${[r, g, b].map((value) => Math.round(Math.max(0, Math.min(255, value))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}
export function mix(a: string, b: string, amount: number) {
  const [x, y] = [rgb(a), rgb(b)];
  return toHex(x.map((value, index) => value + (y[index] - value) * amount));
}
function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((value) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Black or white text, whichever reads better on the given fill. */
export function inkOn(fill: string) {
  return luminance(fill) > 0.32 ? "#07070A" : "#FFFFFF";
}
/** Team colours must stay readable on the near-black background. */
export function onDark(hex: string) {
  const color = safeColor(hex);
  const light = luminance(color);
  return light < 0.06 ? mix(color, "#FFFFFF", 0.55) : light < 0.14 ? mix(color, "#FFFFFF", 0.3) : color;
}
export function accentOf(data: ResultGraphicRenderData) {
  return safeColor(data.accentColor ?? leagueAccentColor({ code: data.leagueCode }));
}

/* ------------------------------------------------------------------ */
/* Text                                                                */
/* ------------------------------------------------------------------ */

type Anchor = "start" | "middle" | "end";
type Run = { svg: string; start: number; end: number };

/** Outlined text (no fonts needed at render time) that also reports its extent. */
export function run(x: number, y: number, value: string, size: number, width: number, color: string, weight = 700, anchor: Anchor = "start", role: GraphicFontRole = "text"): Run {
  if (!value.trim()) return { svg: "", start: x, end: x };
  const outline = outlineGraphicText(value, x, y, size, Math.max(1, width), weight, anchor, role);
  return {
    svg: `<g aria-label="${escapeXml(outline.value)}"><path fill="${color}" d="${outline.path}"/></g>`,
    start: outline.bounds.x1, end: outline.bounds.x2,
  };
}
const tx = (...args: Parameters<typeof run>) => run(...args).svg;

/** Outline-only text (big car numbers behind the driver). */
function strokeText(x: number, y: number, value: string, size: number, width: number, color: string, strokeWidth: number, anchor: Anchor = "middle", opacity = 1) {
  if (!value.trim()) return "";
  const outline = outlineGraphicText(value, x, y, size, width, 900, anchor, "display");
  // Fonts build digits from overlapping pieces; stroking them directly draws every
  // inner overlap. A mask keeps only the stroke OUTSIDE the filled shape: one clean
  // contour per digit (twice the width, as the inner half is masked away).
  const id = clipId("number");
  const pad = strokeWidth * 2;
  const { x1, y1, x2, y2 } = outline.bounds;
  const box = `x="${(x1 - pad).toFixed(1)}" y="${(y1 - pad).toFixed(1)}" width="${(x2 - x1 + pad * 2).toFixed(1)}" height="${(y2 - y1 + pad * 2).toFixed(1)}"`;
  return `<defs><mask id="${id}" maskUnits="userSpaceOnUse" ${box}><rect ${box} fill="#FFFFFF"/><path d="${outline.path}" fill="#000000"/></mask></defs>
    <path d="${outline.path}" fill="none" stroke="${color}" stroke-width="${strokeWidth * 2}" stroke-linejoin="round" opacity="${opacity}" mask="url(#${id})"/>`;
}

/** Italic-looking text through a skew around the baseline. */
function italic(content: string, x: number, y: number, skew = -10) {
  const shift = -Math.tan((skew * Math.PI) / 180) * y;
  return `<g transform="translate(${shift.toFixed(2)} 0) skewX(${skew})">${content}</g>`;
}

/** League and role tags people add to their Discord name: "F2", "[F4]", "CoTC", "TC". */
const NAME_TAG = /^[\[(]?(?:F[1-9]|TC|CoTC|CTC|TP|CoTP)[\])]?$/i;

/**
 * "Alessio Losacco F2" → "Alessio Losacco", "Max Goozle F4 CoTC" → "Max Goozle".
 * Tags are only removed while at least two words remain, so "Haas F1" stays.
 */
export function graphicDisplayName(name: string): string {
  const parts = name.trim().split(/\s+/u).filter(Boolean);
  while (parts.length > 2 && NAME_TAG.test(parts[parts.length - 1])) parts.pop();
  while (parts.length > 2 && NAME_TAG.test(parts[0])) parts.shift();
  return parts.join(" ");
}

export function splitName(name: string) {
  const parts = graphicDisplayName(name).split(/\s+/u);
  if (parts.length < 2) return { first: "", last: parts[0] ?? "" };
  return { first: parts.slice(0, -1).join(" "), last: parts[parts.length - 1] };
}

/** "Alessio SASACKO": first name regular, family name bold and upper case. */
function nameRun(x: number, y: number, name: string, size: number, width: number, color: string) {
  const { first, last } = splitName(name);
  if (!first) return `<g aria-label="${escapeXml(name)}">${tx(x, y, last.toUpperCase(), size, width, color, 900)}</g>`;
  const firstRun = run(x, y, first, size, width * 0.5, color, 400);
  const gap = size * 0.28;
  return `<g aria-label="${escapeXml(name)}">${firstRun.svg}${tx(firstRun.end + gap, y, last.toUpperCase(), size, Math.max(20, width - (firstRun.end - x) - gap), color, 900)}</g>`;
}

/* ------------------------------------------------------------------ */
/* Images                                                              */
/* ------------------------------------------------------------------ */

/** Width/height of a PNG data URL (hydrated assets are always PNG). */
export function pngSize(url: string | null | undefined): { width: number; height: number } | null {
  if (!url?.startsWith("data:image/png;base64,")) return null;
  try {
    const bytes = Buffer.from(url.slice(22, 22 + 44), "base64");
    if (bytes.length < 24 || bytes.toString("ascii", 12, 16) !== "IHDR") return null;
    const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
    return width > 0 && height > 0 ? { width, height } : null;
  } catch {
    return null;
  }
}

let clipCounter = 0;
/** Restart element ids so the same data always yields the same SVG. */
export function resetGraphicIds() {
  clipCounter = 0;
}
function clipId(prefix: string) {
  clipCounter += 1;
  return `${prefix}-${clipCounter}`;
}

/**
 * Driver artwork inside a box. Full-body renders (tall PNGs like the official
 * driver pictures) are shown from head to waist; half-body renders stand on the
 * bottom edge; profile photos fill the box anchored at the top.
 */
export function artwork(driver: { imageDataUrl?: string | null; imageKind?: "render" | "profile"; name: string; teamColor: string }, x: number, y: number, w: number, h: number, visible = 0.56, align: "center" | "left" | "right" = "center") {
  const url = driver.imageDataUrl;
  const id = clipId("art");
  const clip = `<defs><clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></clipPath></defs>`;
  // No picture: leave the space to the big car number instead of a placeholder figure.
  if (!url || !/^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(url)) return "";
  if (driver.imageKind !== "render") return `${clip}<g clip-path="url(#${id})">${image(url, x, y, w, h, "slice", "xMidYMin")}</g>`;
  const size = pngSize(url);
  const ratio = size ? size.height / size.width : 1.3;
  let imageH: number, imageW: number;
  if (ratio > 1.7) {
    imageH = h / visible;
    imageW = imageH / ratio;
    if (imageW > w * 1.25) { imageW = w * 1.25; imageH = imageW * ratio; }
  } else {
    imageH = h;
    imageW = imageH / ratio;
    if (imageW > w) { imageW = w; imageH = imageW * ratio; }
  }
  const imageX = align === "left" ? x : align === "right" ? x + w - imageW : x + (w - imageW) / 2;
  const imageY = ratio > 1.7 ? y + h * 0.02 : y + h - imageH;
  return `${clip}<g clip-path="url(#${id})"><image href="${url}" x="${imageX.toFixed(1)}" y="${imageY.toFixed(1)}" width="${imageW.toFixed(1)}" height="${imageH.toFixed(1)}" preserveAspectRatio="xMidYMid meet"/></g>`;
}

/* ------------------------------------------------------------------ */
/* Shared frame                                                        */
/* ------------------------------------------------------------------ */

function stripes(width: number, height: number, opacity = 0.03) {
  let svg = "";
  for (let index = -6; index * 150 < width + height; index++) {
    const x = index * 150;
    svg += `<path d="M${x} ${height}L${x + height * 0.62} 0h${index % 3 ? 38 : 64}L${x + (index % 3 ? 38 : 64)} ${height}z" fill="#FFFFFF" opacity="${index % 3 ? opacity * 0.6 : opacity}"/>`;
  }
  return svg;
}

export function contextLine(data: ResultGraphicRenderData) {
  return [data.seasonName, data.round ? `ROUND ${String(data.round).padStart(2, "0")}` : null, data.raceName]
    .filter(Boolean).join("  ·  ").toUpperCase();
}

function logoMark(data: ResultGraphicRenderData, x: number, y: number, accent: string) {
  const label = leagueShortLabel(data.leagueCode);
  const logo = data.frlLogoDataUrl ? image(data.frlLogoDataUrl, x, y, 120, 58) : tx(x, y + 46, "FRL", 44, 110, broadcast.white, 900);
  const tagX = x + 136;
  return `${logo}<path d="M${tagX + 16} ${y + 4}h${92}l-16 50h-92z" fill="${accent}"/>
    ${tx(tagX + 46, y + 44, label, 30, 70, inkOn(accent), 900, "middle", "display")}`;
}

function frame(data: ResultGraphicRenderData, width: number, height: number, accent: string, body: string) {
  const watermark = data.draft
    ? `<g opacity=".18" transform="rotate(-18 ${width / 2} ${height / 2})">${tx(width / 2, height / 2 + 80, "ENTWURF", 220, width * 0.7, broadcast.white, 900, "middle", "display")}</g>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <title>${escapeXml(`${data.title} · ${contextLine(data)}`)}</title>
    <rect width="${width}" height="${height}" fill="${broadcast.background}"/>
    ${stripes(width, height)}
    <rect width="${width}" height="${height}" fill="url(#vignette)"/>
    <defs><radialGradient id="vignette" cx=".85" cy="0" r="1"><stop stop-color="${accent}" stop-opacity=".09"/><stop offset=".6" stop-color="${accent}" stop-opacity="0"/></radialGradient></defs>
    ${body}
    ${watermark}
  </svg>`;
}

/** Header of the landscape tables: logo, league tag, context and accent bars. */
function tableHeader(data: ResultGraphicRenderData, width: number, accent: string) {
  const context = run(330, 80, contextLine(data), 38, Math.min(1500, width - 900), broadcast.white, 900, "start", "display");
  const barStart = Math.max(context.end + 70, 1100);
  return `${logoMark(data, 40, 30, accent)}
    ${italic(context.svg, 0, 82)}
    <path d="M${barStart + 24} 36H${width}v24H${barStart}z" fill="${accent}"/>
    <path d="M${barStart - 6} 70H${width}v8H${barStart - 9}z" fill="${accent}" opacity=".6"/>`;
}

/* ------------------------------------------------------------------ */
/* Tables                                                              */
/* ------------------------------------------------------------------ */

type Cell = { value: string; color?: string; weight?: number; size?: number; role?: GraphicFontRole };
export type Column = {
  label: string; x: number; width: number; align: Anchor;
  cell: (row: GraphicRow, index: number) => Cell | string | null;
};

function changeMark(x: number, y: number, change: number | null | undefined, ink: string | null) {
  if (change === null || change === undefined) return "";
  if (change === 0) return tx(x, y, "–", 22, 30, ink ?? broadcast.muted, 700);
  const up = change > 0;
  const color = ink ?? (up ? broadcast.green : broadcast.red);
  const triangle = up ? `M${x} ${y - 3}l8 -12l8 12z` : `M${x} ${y - 15}l8 12l8 -12z`;
  return `<path d="${triangle}" fill="${color}"/>${tx(x + 21, y, String(Math.abs(change)), 20, 34, color, 700)}`;
}

function teamMark(row: GraphicRow, x: number, y: number, h: number, highlightInk: string | null) {
  if (row.teamLogoDataUrl) return image(row.teamLogoDataUrl, x, y + h * 0.18, 44, h * 0.64);
  const color = highlightInk ?? onDark(row.teamColor);
  return `<path d="M${x + 12} ${y + h * 0.24}h26l-10 ${h * 0.52}h-26z" fill="${color}"/>`;
}

/** Shared driver/team table with highlighted top three. */
function table(data: ResultGraphicRenderData, accent: string, columns: Column[], options: { x: number; top: number; width: number; rowHeight: number; showChange: boolean; nameLabel: string; teamColumn: boolean }) {
  const { x, top, width, rowHeight: rh, showChange, nameLabel, teamColumn } = options;
  const nameX = x + (showChange ? 160 : 110);
  const nameWidth = teamColumn ? 360 : 640;
  const logoX = nameX + nameWidth + 18;
  const teamX = logoX + 58;
  const headers = [
    tx(nameX, top - 18, nameLabel, 18, 200, broadcast.muted, 600),
    teamColumn ? tx(teamX, top - 18, "TEAM", 18, 200, broadcast.muted, 600) : "",
    ...columns.map((column) => tx(column.x, top - 18, column.label, 17, column.width, broadcast.muted, 600, column.align)),
  ].join("");
  const rows = data.rows.map((row, index) => {
    const y = top + index * rh;
    const baseline = y + rh * 0.66;
    const size = Math.min(30, rh * 0.46);
    const fill = index === 0 ? accent : index === 1 ? mix(accent, broadcast.background, 0.7) : index === 2 ? mix(accent, broadcast.background, 0.85) : index % 2 ? broadcast.surface : "none";
    const highlightInk = index === 0 ? inkOn(accent) : null;
    const textColor = highlightInk ?? broadcast.white;
    const status = row.status && !["FINISHED", "CLASSIFIED"].includes(row.status) ? row.status : null;
    const cells = columns.map((column) => {
      const raw = column.cell(row, index);
      if (raw === null || raw === "") return "";
      const cell: Cell = typeof raw === "string" ? { value: raw } : raw;
      const color = highlightInk ?? cell.color ?? broadcast.white;
      return tx(column.x, baseline, cell.value, cell.size ?? Math.min(26, rh * 0.4), column.width, color, cell.weight ?? 700, column.align, cell.role ?? "text");
    }).join("");
    return `<g class="result-row">
      ${fill === "none" ? "" : `<rect x="${x}" y="${y}" width="${width}" height="${rh - 3}" fill="${fill}"/>`}
      ${index > 2 ? `<rect x="${x}" y="${y}" width="5" height="${rh - 3}" fill="${onDark(row.teamColor)}"/>` : ""}
      ${tx(x + 58, baseline, String(row.position), size + 4, 70, textColor, 900, "middle")}
      ${showChange ? changeMark(x + 104, baseline - 2, row.change, highlightInk) : ""}
      ${teamColumn ? nameRun(nameX, baseline, row.name, size, nameWidth, textColor)
        : `${teamMark(row, nameX, y, rh - 3, highlightInk)}${tx(nameX + 60, baseline, row.name.toUpperCase(), size, nameWidth - 60, highlightInk ?? onDark(row.teamColor), 900)}`}
      ${teamColumn ? teamMark(row, logoX, y, rh - 3, highlightInk) : ""}
      ${teamColumn ? tx(teamX, baseline, row.teamName.toUpperCase(), size - 3, 330, highlightInk ?? onDark(row.teamColor), 900) : ""}
      ${status ? `<rect x="${x + width - 4}" y="${y}" width="4" height="${rh - 3}" fill="${broadcast.red}"/>` : ""}
      ${cells}
    </g>`;
  }).join("");
  return `<rect x="${x}" y="${top - 56}" width="${width}" height="4" fill="${accent}"/>${headers}${rows}`;
}

/** Right-hand card: big outlined number, driver render, name and team. */
function leaderCard(driver: GraphicDriver | null, label: string, accent: string, x: number, labelY: number, top: number, width: number, height: number) {
  const heading = `${italic(tx(x + width / 2, labelY - 4, label, 84, width, broadcast.white, 900, "middle", "display"), 0, labelY - 4, -8)}
    <rect x="${x}" y="${top - 56}" width="${width}" height="4" fill="${accent}"/>`;
  if (!driver) return heading;
  const color = onDark(driver.teamColor);
  const artTop = top - 20;
  const artHeight = Math.min(height * 0.72, 880);
  const fadeId = clipId("fade");
  const duo = driver.secondaryImageDataUrl
    ? `${artwork({ ...driver, imageDataUrl: driver.secondaryImageDataUrl }, x + width * 0.42, artTop + 30, width * 0.58, artHeight - 30, 0.56, "right")}
       ${artwork(driver, x, artTop, width * 0.6, artHeight, 0.56, "left")}`
    : artwork(driver, x + width * 0.04, artTop, width * 0.92, artHeight);
  const nameY = artTop + artHeight - 40;
  const { first, last } = splitName(driver.name);
  const names = driver.lineupNames?.length
    ? driver.lineupNames.slice(0, 2).map((name, index) => {
      const parts = splitName(name);
      const cx = x + width * (index === 0 ? 0.27 : 0.73);
      return `${tx(cx, nameY - 34, parts.first, 64, width * 0.42, broadcast.white, 400, "middle", "script")}
        ${tx(cx, nameY + 18, parts.last.toUpperCase(), 46, width * 0.46, color, 900, "middle", "display")}`;
    }).join("")
    : `<g aria-label="${escapeXml(driver.name)}">${first ? tx(x + width / 2 - 30, nameY - 40, first, 104, width * 0.62, broadcast.white, 400, "middle", "script") : ""}
       ${tx(x + width / 2, nameY + 40, last.toUpperCase(), 96, width - 40, color, 900, "middle", "display")}</g>`;
  return `${heading}
    ${strokeText(x + width / 2, artTop + artHeight * 0.62, driver.badge ?? (driver.number ? String(driver.number) : ""), 520, width * 0.98, color, 14)}
    ${duo}
    <defs><linearGradient id="${fadeId}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${broadcast.background}" stop-opacity="0"/><stop offset=".7" stop-color="${broadcast.background}"/></linearGradient></defs>
    <rect x="${x}" y="${artTop + artHeight * 0.62}" width="${width}" height="${artHeight * 0.4}" fill="url(#${fadeId})"/>
    ${names}
    ${tx(x + width / 2, nameY + 100, driver.teamName.toUpperCase(), 34, width - 60, broadcast.white, 900, "middle")}
    ${driver.teamLogoDataUrl ? image(driver.teamLogoDataUrl, x + width / 2 - 40, nameY + 122, 80, 56) : ""}
    ${driver.detail ? tx(x + width / 2, nameY + (driver.teamLogoDataUrl ? 222 : 160), driver.detail, 30, width - 60, broadcast.muted, 700, "middle") : ""}`;
}

type TableSpec = {
  width: number; columns: (x: number) => Column[]; nameLabel: string; teamColumn: boolean; showChange: boolean; panel: number;
};

function tableLayout(data: ResultGraphicRenderData, spec: TableSpec) {
  const accent = accentOf(data);
  const top = 340;
  const count = Math.max(1, data.rows.length);
  const rowHeight = count <= 22 ? 64 : Math.max(34, Math.floor(1408 / count));
  const footerHeight = data.footer ? 84 : 0;
  const height = Math.max(1300, top + count * rowHeight + footerHeight + 90);
  if (height > 8192) throw new Error("RESULT_GRAPHIC_TOO_MANY_ROWS");
  const x = 40;
  const tableWidth = spec.width - x - spec.panel - 70;
  const panelX = x + tableWidth + 50;
  const footerY = top + count * rowHeight + 58;
  const footer = data.footer
    ? `${tx(x + 20, footerY, data.footer.label, 26, 260, accent, 900, "start", "display")}${nameRun(x + 300, footerY, data.footer.name, 30, 500, broadcast.white)}${tx(x + 840, footerY, data.footer.value, 28, 260, broadcast.purple, 700, "start", "mono")}`
    : "";
  const body = `${tableHeader(data, spec.width, accent)}
    ${italic(tx(x + 30, 232, data.title.toUpperCase(), 84, tableWidth - 60, broadcast.white, 900, "start", "display"), 0, 232, -8)}
    ${table(data, accent, spec.columns(x), { x, top, width: tableWidth, rowHeight, showChange: spec.showChange, nameLabel: spec.nameLabel, teamColumn: spec.teamColumn })}
    ${footer}
    ${leaderCard(data.leader, data.leaderLabel, accent, panelX, 236, top, spec.width - panelX - 40, height - top)}
    ${tx(x, height - 30, "F1 REALISTIC LEAGUE  ·  FRL RACE CONTROL", 20, 900, broadcast.muted, 700)}`;
  return { width: spec.width, height, svg: frame(data, spec.width, height, accent, body) };
}

const statTone = (label: string, value: string): string | undefined => {
  if (!value) return undefined;
  switch (label) {
    case "P1": return broadcast.gold;
    case "P2": return broadcast.silver;
    case "P3": return broadcast.bronze;
    case "TOP 5": return broadcast.green;
    case "TOP 10": return broadcast.blue;
    case "BEST Q": return broadcast.blue;
    case "FL": case "POLE": return broadcast.purple;
    case "DNF": case "DSQ": return broadcast.red;
    case "SP": return Number(value) >= 6 ? broadcast.red : broadcast.gold;
    default: return undefined;
  }
};

function standingsColumns(data: ResultGraphicRenderData, start: number, spacing: number) {
  return (x: number): Column[] => {
    const base = x + start;
    const stats = data.statColumns ?? [];
    return [
      { label: "PUNKTE", x: base, width: 110, align: "middle", cell: (row) => ({ value: row.primary, weight: 900, size: 30 }) },
      { label: "INT.", x: base + 100, width: 80, align: "middle", cell: (row) => ({ value: row.interval ?? "", color: broadcast.white, weight: 400, role: "mono", size: 22 }) },
      { label: "GAP", x: base + 190, width: 90, align: "middle", cell: (row) => ({ value: row.gap ?? "", color: broadcast.muted, weight: 400, role: "mono", size: 22 }) },
      ...stats.map((label, index): Column => ({
        label, x: base + 290 + index * spacing, width: spacing - 8, align: "middle",
        cell: (row) => { const value = row.stats?.[index] ?? ""; return value ? { value, color: statTone(label, value), role: "mono", weight: 700, size: 22 } : null; },
      })),
    ];
  };
}

function raceColumns(data: ResultGraphicRenderData) {
  const hasLaps = data.rows.some((row) => row.laps);
  return (x: number): Column[] => {
    const base = x + 1080;
    return [
      { label: "TIME / GAP", x: base, width: 200, align: "middle", cell: (row) => {
        const status = row.status && !["FINISHED", "CLASSIFIED"].includes(row.status) ? row.status : null;
        return status ? { value: status, color: broadcast.red, weight: 900 } : { value: row.primary, weight: 700, role: "mono", size: 24 };
      } },
      { label: "STRAFE", x: base + 175, width: 120, align: "middle", cell: (row) => row.penalty ? { value: row.penalty, color: broadcast.red, size: 20, weight: 700, role: "mono" } : null },
      { label: "BEST", x: base + 320, width: 150, align: "middle", cell: (row) => row.bestLap && row.bestLap !== "—" ? { value: row.bestLap, color: row.fastest ? broadcast.purple : broadcast.white, role: "mono", weight: row.fastest ? 700 : 400, size: 22 } : null },
      { label: "PUNKTE", x: base + 465, width: 90, align: "middle", cell: (row) => row.points ? { value: row.points, weight: 900 } : null },
      ...(hasLaps ? [{ label: "RUNDEN", x: base + 565, width: 80, align: "middle" as const, cell: (row: GraphicRow) => row.laps ? { value: row.laps, role: "mono" as const, weight: 400, size: 22 } : null }] : []),
      { label: "GRID", x: base + (hasLaps ? 655 : 575), width: 70, align: "middle", cell: (row) => row.grid && row.grid !== "—" ? { value: row.grid, role: "mono", weight: 400, size: 22 } : null },
      { label: "SP", x: base + (hasLaps ? 735 : 655), width: 60, align: "middle", cell: (row) => row.licensePoints ? { value: `${row.licensePoints}`, color: broadcast.gold, weight: 900 } : null },
    ];
  };
}

function qualifyingColumns(data: ResultGraphicRenderData) {
  const stages = data.rows.some((row) => row.stats?.some(Boolean));
  return (x: number): Column[] => {
    const base = x + 1080;
    return [
      { label: "TIME", x: base, width: 180, align: "middle", cell: (row) => {
        const status = row.status && !["FINISHED", "CLASSIFIED"].includes(row.status) ? row.status : null;
        return status ? { value: status, color: broadcast.red, weight: 900 } : { value: row.primary, weight: 700, role: "mono", size: 24 };
      } },
      { label: "GAP", x: base + 190, width: 150, align: "middle", cell: (row, index) => index === 0 ? null : { value: row.secondary, color: broadcast.muted, role: "mono", weight: 400, size: 22 } },
      ...(stages ? ["Q1", "Q2", "Q3"].map((label, stage): Column => ({
        label, x: base + 360 + stage * 150, width: 140, align: "middle",
        cell: (row) => { const value = row.stats?.[stage]; return value ? { value, color: broadcast.white, weight: 400, size: 22, role: "mono" } : null; },
      })) : []),
    ];
  };
}

export function standingsGraphic(data: ResultGraphicRenderData, teams: boolean) {
  const statCount = data.statColumns?.length ?? 0;
  const spacing = 78;
  const start = teams ? 820 : 1060;
  const tableWidth = start + 290 + statCount * spacing + 40;
  const panel = teams ? 900 : 700;
  return tableLayout(data, {
    width: 40 + tableWidth + 70 + panel + 40,
    panel,
    columns: standingsColumns(data, start, spacing),
    nameLabel: teams ? "TEAM" : "FAHRER",
    teamColumn: !teams,
    showChange: true,
  });
}

export function classificationGraphic(data: ResultGraphicRenderData, race: boolean) {
  const qualifyingStages = !race && data.rows.some((row) => row.stats?.some(Boolean));
  const tableWidth = race ? 1080 + 830 : 1080 + (qualifyingStages ? 860 : 400);
  const panel = 700;
  return tableLayout(data, {
    width: 40 + tableWidth + 70 + panel + 40,
    panel,
    columns: race ? raceColumns(data) : qualifyingColumns(data),
    nameLabel: "FAHRER",
    teamColumn: true,
    showChange: race,
  });
}

/* ------------------------------------------------------------------ */
/* Posters (portrait 1080 × 1350)                                      */
/* ------------------------------------------------------------------ */

export const POSTER = { width: 1080, height: 1350 } as const;

function posterBackground(color: string, width: number, height: number, id: string) {
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${mix(color, "#FFFFFF", 0.12)}"/><stop offset=".55" stop-color="${color}"/><stop offset="1" stop-color="${mix(color, "#000000", 0.55)}"/></linearGradient></defs>
    <rect width="${width}" height="${height}" fill="url(#${id})"/>${stripes(width, height, 0.07)}`;
}

function posterContext(data: ResultGraphicRenderData) {
  return [data.seasonName, data.round ? `ROUND ${String(data.round).padStart(2, "0")}` : null, data.circuit ?? data.raceName]
    .filter(Boolean).join("  //  ").toUpperCase();
}

/** POLE / WINNER / FASTEST LAP poster in the team colour. */
export function soloPoster(data: ResultGraphicRenderData) {
  const { width, height } = POSTER;
  const driver = data.highlights?.[0] ?? data.leader;
  const accent = accentOf(data);
  const color = safeColor(driver?.teamColor ?? accent);
  const ink = inkOn(color);
  const word = data.template === "FASTEST_LAP" ? "FASTEST LAP" : data.template === "WINNER" ? "WINNER" : "POLE";
  const { first, last } = splitName(driver?.name ?? "");
  const time = driver?.primary ?? "";
  const body = `${posterBackground(color, width, height, "poster-bg")}
    ${strokeText(width / 2 + 60, 760, driver?.number ? String(driver.number) : "", 760, 900, ink === "#FFFFFF" ? "#000000" : "#07070A", 18, "middle", 0.85)}
    ${driver ? artwork(driver, 120, 60, 900, 1040, 0.64) : ""}
    <rect y="${height - 430}" width="${width}" height="430" fill="url(#poster-fade)"/>
    <defs><linearGradient id="poster-fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#000" stop-opacity="0"/><stop offset=".4" stop-color="#000" stop-opacity=".62"/><stop offset="1" stop-color="#000" stop-opacity=".96"/></linearGradient></defs>
    <rect x="36" y="40" width="16" height="560" fill="#07070A"/>
    <g transform="rotate(-90 92 560)">${tx(92, 560, time, 64, 520, "#07070A", 700, "start", "mono")}</g>
    <g transform="translate(${width - 360} 40)">${logoMark(data, 60, 0, accent)}</g>
    ${tx(64, 1000, word, word.length > 6 ? 130 : 190, width - 128, "#07070A", 900, "start", "display")}
    ${tx(68, 1056, posterContext(data), 28, width - 136, "#FFFFFF", 400, "start", "mono")}
    <g aria-label="${escapeXml(driver?.name ?? "")}">${first ? tx(90, 1160, first, 96, 600, "#FFFFFF", 400, "start", "script") : ""}
    ${tx(64, 1262, last.toUpperCase(), 110, width - 230, mix(color, "#FFFFFF", 0.15), 900, "start", "display")}</g>
    ${driver?.teamLogoDataUrl ? image(driver.teamLogoDataUrl, width - 150, 1170, 100, 96) : ""}
    ${tx(64, 1310, (driver?.teamName ?? "").toUpperCase(), 28, width - 128, "#FFFFFF", 900)}`;
  return { width, height, svg: frame(data, width, height, accent, body) };
}

/** FRONT ROW poster: both drivers, split in their team colours. */
export function frontRowPoster(data: ResultGraphicRenderData) {
  const { width, height } = POSTER;
  const [left, right] = data.highlights ?? [];
  const accent = accentOf(data);
  const leftColor = safeColor(left?.teamColor ?? accent), rightColor = safeColor(right?.teamColor ?? accent);
  const caption = (driver: GraphicDriver | undefined, x: number, anchor: Anchor) => {
    if (!driver) return "";
    const { first, last } = splitName(driver.name);
    const logoX = anchor === "start" ? x : x - 56;
    const teamX = driver.teamLogoDataUrl ? (anchor === "start" ? x + 68 : x - 68) : x;
    return `${driver.teamLogoDataUrl ? image(driver.teamLogoDataUrl, logoX, 1168, 56, 44) : ""}
      ${tx(teamX, 1202, driver.teamName.toUpperCase(), 22, 400, onDark(driver.teamColor), 900, anchor)}
      ${nameRun(anchor === "start" ? x : x - 470, 1262, `${first} ${last}`.trim(), 44, 470, "#FFFFFF")}
      ${tx(x, 1306, driver.primary ?? "", 28, 300, mix(accent, "#FFFFFF", 0.2), 700, anchor, "mono")}`;
  };
  const body = `<defs><linearGradient id="front-bg" x1="0" y1="0" x2="1" y2="0"><stop stop-color="${mix(leftColor, "#000000", 0.25)}"/><stop offset=".48" stop-color="${mix(leftColor, "#000000", 0.55)}"/><stop offset=".52" stop-color="${mix(rightColor, "#000000", 0.55)}"/><stop offset="1" stop-color="${mix(rightColor, "#000000", 0.25)}"/></linearGradient>
      <linearGradient id="front-fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#000" stop-opacity="0"/><stop offset=".6" stop-color="#000" stop-opacity=".75"/><stop offset="1" stop-color="#000"/></linearGradient></defs>
    <rect width="${width}" height="${height}" fill="url(#front-bg)"/>${stripes(width, height, 0.05)}
    ${left ? artwork(left, -120, 80, 680, 1000, 0.55, "left") : ""}
    ${right ? artwork(right, 520, 80, 680, 1000, 0.55, "right") : ""}
    <rect y="620" width="${width}" height="${height - 620}" fill="url(#front-fade)"/>
    <g transform="translate(${width / 2 - 190} 36)">${logoMark(data, 60, 0, accent)}</g>
    ${tx(width / 2, 760, (data.seasonName ?? "").toUpperCase(), 30, 700, "#FFFFFF", 700, "middle", "mono")}
    ${tx(width / 2, 806, [data.round ? `ROUND ${String(data.round).padStart(2, "0")}` : null, data.circuit ?? data.raceName].filter(Boolean).join("  ").toUpperCase(), 34, 860, "#FFFFFF", 400, "middle", "mono")}
    ${tx(width / 2, 975, "FRONT", 170, 920, "#FFFFFF", 900, "middle", "display")}
    ${tx(width / 2, 1135, "ROW", 170, 920, "#FFFFFF", 900, "middle", "display")}
    <rect x="${width / 2 - 260}" y="1000" width="520" height="10" fill="${accent}"/>
    ${caption(left, 40, "start")}
    ${caption(right, width - 40, "end")}`;
  return { width, height, svg: frame(data, width, height, accent, body) };
}

/* ------------------------------------------------------------------ */
/* Podium and grid (landscape 1920 × 1080+)                            */
/* ------------------------------------------------------------------ */

function landscapeHeader(data: ResultGraphicRenderData, width: number, accent: string) {
  return `${tableHeader(data, width, accent)}${italic(tx(70, 226, data.title.toUpperCase(), 84, width - 140, broadcast.white, 900, "start", "display"), 0, 226, -8)}`;
}

export function podiumGraphic(data: ResultGraphicRenderData) {
  const width = 1920, height = 1080;
  const accent = accentOf(data);
  const drivers = data.highlights ?? [];
  const order = drivers.length === 3 ? [drivers[1], drivers[0], drivers[2]] : drivers;
  const columnWidth = 560, gap = 40, startX = (width - columnWidth * order.length - gap * (order.length - 1)) / 2;
  const columns = order.map((driver, index) => {
    const x = startX + index * (columnWidth + gap);
    const winner = driver.position === 1;
    const y = winner ? 280 : 340;
    const h = 980 - y;
    const color = safeColor(driver.teamColor);
    const id = clipId("podium");
    const { first, last } = splitName(driver.name);
    return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${mix(color, "#000000", 0.2)}"/><stop offset="1" stop-color="${mix(color, "#000000", 0.8)}"/></linearGradient></defs>
      <rect x="${x}" y="${y}" width="${columnWidth}" height="${h}" fill="url(#${id})"/>
      ${strokeText(x + columnWidth / 2, y + 380, String(driver.number || ""), 400, columnWidth - 40, "#000000", 10, "middle", 0.5)}
      ${artwork(driver, x, y + 10, columnWidth, h - 190, 0.58)}
      <rect x="${x}" y="${y + h - 200}" width="${columnWidth}" height="200" fill="#000" opacity=".72"/>
      <path d="M${x} ${y}h120l-20 70H${x}z" fill="${winner ? accent : "#FFFFFF"}"/>
      ${tx(x + 52, y + 54, `P${driver.position ?? index + 1}`, 40, 90, winner ? inkOn(accent) : "#07070A", 900, "middle", "display")}
      <g aria-label="${escapeXml(driver.name)}">${first ? tx(x + 30, y + h - 132, first, 62, columnWidth - 60, "#FFFFFF", 400, "start", "script") : ""}
      ${tx(x + 24, y + h - 78, last.toUpperCase(), 52, columnWidth - 110, onDark(color), 900, "start", "display")}</g>
      ${driver.teamLogoDataUrl ? image(driver.teamLogoDataUrl, x + columnWidth - 84, y + h - 130, 64, 56) : ""}
      ${tx(x + 24, y + h - 30, driver.teamName.toUpperCase(), 24, columnWidth - 48, "#FFFFFF", 900)}`;
  }).join("");
  const body = `${landscapeHeader(data, width, accent)}${columns}
    ${tx(70, height - 30, "F1 REALISTIC LEAGUE  ·  FRL RACE CONTROL", 18, 700, broadcast.muted, 700)}`;
  return { width, height, svg: frame(data, width, height, accent, body) };
}

export function gridGraphic(data: ResultGraphicRenderData) {
  const width = 1920;
  const accent = accentOf(data);
  const tileW = 820, tileH = 120, rowGap = 26;
  const rows = Math.ceil(data.rows.length / 2);
  const height = Math.max(1080, 330 + rows * (tileH + rowGap) + 100);
  if (height > 8192) throw new Error("RESULT_GRAPHIC_TOO_MANY_ROWS");
  const tiles = data.rows.map((row, index) => {
    const column = index % 2;
    const x = column === 0 ? 120 : 980;
    const y = 300 + Math.floor(index / 2) * (tileH + rowGap) + (column ? 60 : 0);
    const color = onDark(row.teamColor);
    return `<g class="result-row">
      <rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" fill="${broadcast.surface}"/>
      <rect x="${x}" y="${y}" width="8" height="${tileH}" fill="${color}"/>
      <path d="M${x + 8} ${y}h110l-26 ${tileH}H${x + 8}z" fill="${index === 0 ? accent : "#16171E"}"/>
      ${tx(x + 58, y + 80, String(row.position), 56, 90, index === 0 ? inkOn(accent) : broadcast.white, 900, "middle")}
      ${row.imageDataUrl ? artwork({ ...row, imageDataUrl: row.imageDataUrl }, x + tileW - 150, y + 4, 140, tileH - 4, 0.38) : ""}
      ${nameRun(x + 140, y + 62, row.name, 36, 470, broadcast.white)}
      ${row.teamLogoDataUrl ? image(row.teamLogoDataUrl, x + 140, y + 76, 36, 30) : ""}
      ${tx(x + (row.teamLogoDataUrl ? 186 : 140), y + 100, row.teamName.toUpperCase(), 22, 420, color, 900)}
    </g>`;
  }).join("");
  const body = `${landscapeHeader(data, width, accent)}${tiles}
    ${tx(70, height - 30, "F1 REALISTIC LEAGUE  ·  FRL RACE CONTROL", 18, 700, broadcast.muted, 700)}`;
  return { width, height, svg: frame(data, width, height, accent, body) };
}
