/**
 * Expression language of the Racing League Tools "flex renderer".
 *
 * `{Path.To.Value, Converter=Name, Parameter=Value}` – innermost braces are
 * evaluated first and substituted as text, so variables can hold paths
 * (`{{Type}}`), names can be built from data (`{Standard {Item.Team.Name}}`) and
 * localisation keys (`[...]`) work inside expressions. Text coming from data is
 * protected so names containing braces or brackets are never re-evaluated.
 */

const ESCAPES: Array<[string, string]> = [
  ["//{", "\uE000"], ["//}", "\uE001"], ["//[", "\uE002"], ["//]", "\uE003"],
  ["//<", "\uE004"], ["//>", "\uE005"], ["//=", "\uE006"], ["//:", "\uE007"], ["//;", "\uE008"],
];
const PROTECT: Array<[string, string]> = [["{", "\uE010"], ["}", "\uE011"], ["[", "\uE012"], ["]", "\uE013"]];
const RESTORE = new Map<string, string>([
  ...ESCAPES.map(([raw, mark]) => [mark, raw.slice(2)] as [string, string]),
  ...PROTECT.map(([raw, mark]) => [mark, raw] as [string, string]),
]);

function protectEscapes(value: string) {
  let out = value;
  for (const [raw, mark] of ESCAPES) out = out.split(raw).join(mark);
  return out;
}
function protectData(value: string) {
  let out = value;
  for (const [raw, mark] of PROTECT) out = out.split(raw).join(mark);
  return out;
}
export function restoreText(value: string) {
  return value.replace(/[\uE000-\uE013]/g, (mark) => RESTORE.get(mark) ?? mark);
}

export interface ExpressionScope {
  /** Data roots such as Session, Season, Item, ItemIndex. */
  root(name: string): { found: boolean; value: unknown };
  /** Variables: block vars → public properties → localisation vars → theme globals. */
  variable(name: string): { found: boolean; value: unknown };
  /** Localisation strings for `[KEY]`. */
  localize(key: string): string | undefined;
}

export class RltDate {
  constructor(readonly date: Date) {}
  toString() { return this.date.toISOString(); }
}

export function isEmptyValue(value: unknown) {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.length === 0;
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

export function toText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "True" : "False";
  if (typeof value === "number") return Number.isFinite(value) ? String(Math.round(value * 1e6) / 1e6) : "0";
  if (value instanceof RltDate) return value.toString();
  if (Array.isArray(value)) return "";
  if (typeof value === "object") {
    const text = (value as { toString?: () => string }).toString;
    if (typeof text === "function" && text !== Object.prototype.toString) return text.call(value);
    return "";
  }
  return String(value);
}

export function toNumber(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string") {
    const parsed = Number.parseFloat(value.trim().replace(",", "."));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (value && typeof value === "object") return toNumber(toText(value));
  return 0;
}

export function toBool(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value > 0;
  if (typeof value === "string") {
    const text = value.trim();
    if (/^true$/i.test(text)) return true;
    if (/^false$/i.test(text) || !text) return false;
    const number = Number(text.replace(",", "."));
    return Number.isFinite(number) && number > 0;
  }
  return false;
}

/** .NET upper-casing keeps ß; JavaScript would turn it into "SS". */
export function upperInvariant(value: string) {
  return value.replace(/ß/g, "\uE0FF").toUpperCase().replace(/\uE0FF/g, "ß");
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function asDate(value: unknown): Date | null {
  if (value instanceof RltDate) return value.date;
  if (value instanceof Date) return value;
  if (typeof value === "string" && value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

/** Subset of .NET custom date format strings used by themes. Dates are already local. */
export function formatDate(date: Date, format: string) {
  const pad = (value: number, length = 2) => String(value).padStart(length, "0");
  return format.replace(/yyyy|yy|MMMM|MMM|MM|M|dddd|ddd|dd|d|HH|H|hh|h|mm|m|ss|s|tt/g, (token) => {
    switch (token) {
      case "yyyy": return String(date.getUTCFullYear());
      case "yy": return pad(date.getUTCFullYear() % 100);
      case "MMMM": return MONTHS[date.getUTCMonth()];
      case "MMM": return MONTHS[date.getUTCMonth()].slice(0, 3);
      case "MM": return pad(date.getUTCMonth() + 1);
      case "M": return String(date.getUTCMonth() + 1);
      case "dddd": return DAYS[date.getUTCDay()];
      case "ddd": return DAYS[date.getUTCDay()].slice(0, 3);
      case "dd": return pad(date.getUTCDate());
      case "d": return String(date.getUTCDate());
      case "HH": return pad(date.getUTCHours());
      case "H": return String(date.getUTCHours());
      case "hh": return pad(date.getUTCHours() % 12 || 12);
      case "h": return String(date.getUTCHours() % 12 || 12);
      case "mm": return pad(date.getUTCMinutes());
      case "m": return String(date.getUTCMinutes());
      case "ss": return pad(date.getUTCSeconds());
      case "s": return String(date.getUTCSeconds());
      default: return date.getUTCHours() < 12 ? "AM" : "PM";
    }
  });
}

function parseParameters(text: string) {
  const out: Record<string, string> = {};
  for (const part of text.split(";")) {
    const index = part.indexOf(":");
    if (index > 0) out[part.slice(0, index).trim().toLowerCase()] = part.slice(index + 1).trim();
  }
  return out;
}

function isMissing(value: unknown) {
  return value === null || value === undefined;
}

export function applyConverter(name: string, value: unknown, parameter: string | undefined, parameters: Record<string, string>): unknown {
  const param = parameter ?? "";
  const text = () => toText(value);
  const number = () => toNumber(value);
  switch (name.toLowerCase()) {
    case "stringtoupper": case "stringtoupperstring": return upperInvariant(text());
    case "stringtolower": case "stringtolowerstring": return text().toLowerCase();
    case "stringequals": return text().toLowerCase() === param.toLowerCase();
    case "stringnotequals": return text().toLowerCase() !== param.toLowerCase();
    case "enumequals": return text().toLowerCase() === param.toLowerCase();
    case "emptyobjecttofalse": return !isEmptyValue(value);
    case "emptyobjecttotrue": return isEmptyValue(value);
    case "boolreverse": return !toBool(value);
    case "numberzerotoempty": return number() === 0 ? "" : value;
    // A path that does not resolve is not a number: comparisons fail instead of treating it as 0.
    case "numberequals": return !isMissing(value) && number() === toNumber(param);
    case "numbernotequals": return isMissing(value) || number() !== toNumber(param);
    case "numbergreater": return !isMissing(value) && number() > toNumber(param);
    case "numberless": return !isMissing(value) && number() < toNumber(param);
    case "numberabs": return Math.abs(number());
    case "numberadd": return number() + toNumber(param);
    case "numbersubtract": return number() - toNumber(param);
    case "numbermultiply": return number() * toNumber(param);
    case "numberdivide": { const divisor = toNumber(param); return divisor === 0 ? 0 : number() / divisor; }
    case "numberiseven": return Math.round(number()) % 2 === 0;
    case "numberisodd": return Math.abs(Math.round(number()) % 2) === 1;
    case "numberiszero": return number() === 0;
    case "numberisnotzero": return number() !== 0;
    case "numbertosignedstring": { const n = number(); return n > 0 ? `+${toText(n)}` : toText(n); }
    case "numbergroupwithseparator": {
      const n = Math.round(number());
      return String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, param || ",").replace(/^/, n < 0 ? "-" : "");
    }
    case "stringadd": return text() + param;
    case "stringformat": return text().split("SUB").join(param);
    case "stringformatreverse": return param.split("SUB").join(text());
    case "percentof": { const total = toNumber(param); return total ? Math.round(number() / total * 100) : 0; }
    case "percentto": { const total = number(); return total ? Math.round(toNumber(param) / total * 100) : 0; }
    case "truncatestring": { const max = Math.max(0, Math.round(toNumber(param))); const t = text(); return t.length > max ? `${t.slice(0, max)}...` : t; }
    case "maxstringlength": return text().slice(0, Math.max(0, Math.round(toNumber(param))));
    case "getstringlength": return text().length;
    case "temperaturecelciustofahrenheit": return Math.round(number() * 9 / 5 + 32);
    case "datetodayofmonth": { const d = asDate(value); return d ? d.getUTCDate() : ""; }
    case "datetomonth": { const d = asDate(value); return d ? d.getUTCMonth() + 1 : ""; }
    case "datetomonthinwords": { const d = asDate(value); return d ? MONTHS[d.getUTCMonth()] : ""; }
    case "datetoyear": { const d = asDate(value); return d ? d.getUTCFullYear() : ""; }
    case "datetotime": { const d = asDate(value); return d ? formatDate(d, "H:mm") : ""; }
    case "datecustomformat": {
      const d = asDate(value);
      return d ? formatDate(d, parameters.format ?? param) : "";
    }
    default: return value;
  }
}

const ROOTS = new Set(["Item", "ItemIndex", "ColumnIndex", "ParentItem", "ParentItemIndex"]);

function walkPath(base: unknown, parts: string[]): unknown {
  let current = base;
  for (const part of parts) {
    if (current === null || current === undefined) return null;
    if (!part) return null;
    if (typeof current !== "object") return null;
    current = (current as Record<string, unknown>)[part];
  }
  return current === undefined ? null : current;
}

type BodyResult = { value: unknown; fromData: boolean };

function evaluateBody(body: string, scope: ExpressionScope): BodyResult {
  const match = /^([\s\S]*?)\s*,\s*Converter\s*=\s*([^,]+?)\s*(?:,\s*(Parameters?)\s*=\s*([\s\S]*))?$/.exec(body);
  const rawPath = match ? match[1] : body;
  const path = rawPath.trim();
  // Variable names may end with a space ("Standard " is the reserve team label).
  const exact = rawPath !== path && !rawPath.includes(".") ? scope.variable(rawPath) : { found: false, value: null };
  let result: BodyResult = exact.found ? { value: exact.value, fromData: false } : resolvePath(path, scope);
  if (match) {
    const isMany = match[3]?.toLowerCase() === "parameters";
    const raw = match[4] !== undefined ? restoreText(match[4]) : undefined;
    const value = applyConverter(match[2].trim(), result.value, isMany ? undefined : raw, isMany && raw ? parseParameters(raw) : {});
    result = { value, fromData: result.fromData && typeof value === "string" };
  }
  return result;
}

function resolvePath(path: string, scope: ExpressionScope): BodyResult {
  if (!path) return { value: null, fromData: false };
  const dot = path.indexOf(".");
  const head = dot < 0 ? path : path.slice(0, dot);
  if (ROOTS.has(head)) {
    const root = scope.root(head);
    return { value: dot < 0 ? root.value ?? null : walkPath(root.value, path.slice(dot + 1).split(".")), fromData: true };
  }
  if (dot < 0) {
    const variable = scope.variable(path);
    if (variable.found) return { value: variable.value, fromData: false };
    const root = scope.root(path);
    return { value: root.found ? root.value : null, fromData: root.found };
  }
  const root = scope.root(head);
  if (root.found) return { value: walkPath(root.value, path.slice(dot + 1).split(".")), fromData: true };
  // A variable whose name contains a dot is not allowed, so this is an unknown root.
  return { value: null, fromData: false };
}

function localizeText(text: string, scope: ExpressionScope) {
  if (!text.includes("[")) return text;
  return text.replace(/\[([^[\]{}]*)\]/g, (_, key: string) => scope.localize(key) ?? key);
}

function innermostSpan(text: string): [number, number] | null {
  let open = -1;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "{") open = i;
    else if (text[i] === "}" && open >= 0) return [open, i];
  }
  return null;
}

/** Evaluates a property value. A value that is one whole expression keeps its type (number, bool, object). */
export function evaluate(input: unknown, scope: ExpressionScope): unknown {
  if (typeof input !== "string") return input;
  if (!input.includes("{") && !input.includes("[")) return input;
  let text = protectEscapes(input);
  for (let guard = 0; guard < 400; guard++) {
    const span = innermostSpan(text);
    if (!span) break;
    const body = localizeText(text.slice(span[0] + 1, span[1]), scope);
    const result = evaluateBody(body, scope);
    if (span[0] === 0 && span[1] === text.length - 1) {
      return typeof result.value === "string" ? restoreText(result.value) : result.value;
    }
    const replacement = toText(result.value);
    text = text.slice(0, span[0]) + (result.fromData ? protectData(replacement) : replacement) + text.slice(span[1] + 1);
  }
  return restoreText(localizeText(text, scope));
}

export function evaluateText(input: unknown, scope: ExpressionScope) {
  return toText(evaluate(input, scope));
}
