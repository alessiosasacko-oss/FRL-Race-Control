import { evaluate, evaluateText, toBool, toText, type ExpressionScope } from "./expressions";
import type { RawBlock, ResourceSet } from "./theme";

/* ------------------------------------------------------------------ */
/* Case-insensitive property access (RLT reads "Fontsize" like "FontSize"). */

export function getKey(block: RawBlock, name: string): string | undefined {
  if (name in block) return name;
  const lower = name.toLowerCase();
  return Object.keys(block).find((key) => key.toLowerCase() === lower);
}
export function getProp(block: RawBlock | undefined | null, name: string): unknown {
  if (!block) return undefined;
  const key = getKey(block, name);
  return key === undefined ? undefined : block[key];
}
export function isRecord(value: unknown): value is RawBlock {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
export function getOptions(block: RawBlock, name: string): RawBlock | undefined {
  const value = getProp(block, name);
  return isRecord(value) ? value : undefined;
}

/** Sets "Foreground" or a nested path such as "ImageOptions.Path". */
export function setProp(block: RawBlock, propertyPath: string, value: unknown) {
  const parts = propertyPath.split(".");
  let target = block;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = getKey(target, parts[i]) ?? parts[i];
    const next = target[key];
    if (!isRecord(next)) target[key] = {};
    else target[key] = { ...next };
    target = target[key] as RawBlock;
  }
  const last = parts[parts.length - 1];
  target[getKey(target, last) ?? last] = value;
}

export function deepClone<T>(value: T): T {
  return value === undefined ? value : JSON.parse(JSON.stringify(value)) as T;
}

/** Style properties fill in what the block does not define; option objects are merged key by key. */
function mergeDefaults(base: RawBlock, overrides: RawBlock): RawBlock {
  const out: RawBlock = { ...base };
  for (const [key, value] of Object.entries(overrides)) {
    const existing = getKey(out, key);
    if (existing !== undefined && existing !== key) delete out[existing];
    const previous = existing !== undefined ? base[existing] : undefined;
    out[key] = isRecord(value) && isRecord(previous) ? mergeDefaults(previous, value) : value;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Scope: variables, data roots and resources (components/styles/triggers). */

export type RenderContext = {
  globals: Record<string, unknown>;
  levelVars: Array<Record<string, unknown>>;
  localizationVars: Record<string, unknown>;
  publicProperties: Record<string, unknown>;
  strings: Record<string, string>;
  data: Record<string, unknown>;
  /** Most specific first: layer, layout, theme. */
  resources: ResourceSet[];
};

export class Scope implements ExpressionScope {
  private evaluating = new Set<string>();
  constructor(
    readonly ctx: RenderContext,
    readonly parent: Scope | null = null,
    readonly vars: Record<string, unknown> = {},
    readonly roots: Record<string, unknown> = {},
    readonly inline: ResourceSet | null = null,
    readonly componentVars: Record<string, string> | null = null,
  ) {}

  child(options: { vars?: Record<string, unknown>; roots?: Record<string, unknown>; inline?: ResourceSet | null; componentVars?: Record<string, string> | null }) {
    return new Scope(this.ctx, this, options.vars ?? {}, options.roots ?? {}, options.inline ?? null, options.componentVars ?? null);
  }

  /** `<name>` variables of the enclosing components (inner ones win); styles used inside a component see them too. */
  allComponentVars(): Record<string, string> {
    const chain: Array<Record<string, string>> = [];
    for (let scope: Scope | null = this; scope; scope = scope.parent) if (scope.componentVars) chain.unshift(scope.componentVars);
    return Object.assign({}, ...chain);
  }

  root(name: string) {
    for (let scope: Scope | null = this; scope; scope = scope.parent) {
      if (name in scope.roots) return { found: true, value: scope.roots[name] };
    }
    if (name in this.ctx.data) return { found: true, value: this.ctx.data[name] };
    return { found: false, value: null };
  }

  private rawVariable(name: string): { found: boolean; value: unknown } {
    for (let scope: Scope | null = this; scope; scope = scope.parent) {
      if (Object.prototype.hasOwnProperty.call(scope.vars, name)) return { found: true, value: scope.vars[name] };
    }
    const levels = [this.ctx.publicProperties, this.ctx.localizationVars, ...this.ctx.levelVars, this.ctx.globals];
    for (const level of levels) {
      if (Object.prototype.hasOwnProperty.call(level, name)) return { found: true, value: level[name] };
    }
    return { found: false, value: null };
  }

  variable(name: string) {
    const raw = this.rawVariable(name);
    // Variables may hold expressions ("{Season.Name} [DRIVER LINE-UP]"); evaluate them where they are used.
    if (raw.found && typeof raw.value === "string" && raw.value.includes("{") && !this.evaluating.has(name)) {
      this.evaluating.add(name);
      try { return { found: true, value: evaluate(raw.value, this) }; } finally { this.evaluating.delete(name); }
    }
    return raw;
  }

  localize(key: string) {
    return Object.prototype.hasOwnProperty.call(this.ctx.strings, key) ? this.ctx.strings[key] : undefined;
  }

  private lookup(kind: "components" | "styles" | "triggers", name: string): RawBlock | null {
    for (let scope: Scope | null = this; scope; scope = scope.parent) {
      const found = scope.inline?.[kind].get(name);
      if (found) return found;
    }
    for (const set of this.ctx.resources) {
      const found = set[kind].get(name);
      if (found) return found;
    }
    const lower = name.toLowerCase();
    for (const set of this.ctx.resources) {
      for (const [key, value] of set[kind]) if (key.toLowerCase() === lower) return value;
    }
    return null;
  }
  component(name: string) { return this.lookup("components", name); }
  style(name: string) { return this.lookup("styles", name); }
  trigger(name: string) { return this.lookup("triggers", name); }
}

/* ------------------------------------------------------------------ */
/* Triggers */

type Setter = { property?: string; variable?: string; componentVar?: string; value: unknown };

function conditionPart(trigger: RawBlock, key: string, scope: Scope): boolean | null {
  const condition = getProp(trigger, key);
  if (condition === undefined) return null;
  const compare = getProp(trigger, `${key}Value`);
  const value = evaluate(condition, scope);
  if (compare !== undefined) return toText(value) === toText(evaluate(compare, scope));
  return toBool(value);
}

/** (Condition OR ConditionOr) AND ConditionAnd – the way themes combine them. */
function isActive(trigger: RawBlock, scope: Scope) {
  const main = conditionPart(trigger, "Condition", scope);
  const or = conditionPart(trigger, "ConditionOr", scope);
  const and = conditionPart(trigger, "ConditionAnd", scope);
  const first = (main ?? false) || (or ?? false);
  return first && (and ?? true);
}

function settersOf(trigger: RawBlock): Setter[] {
  const list = getProp(trigger, "Setters");
  const raw: RawBlock[] = Array.isArray(list) ? list.filter(isRecord) : [trigger];
  return raw.map((item) => ({
    property: getProp(item, "Property") as string | undefined,
    variable: getProp(item, "Var") as string | undefined,
    componentVar: getProp(item, "ComponentVar") as string | undefined,
    value: getProp(item, "Value"),
  })).filter((setter) => setter.property || setter.variable || setter.componentVar);
}

export function activeSetters(block: RawBlock, scope: Scope): Setter[] {
  const triggers = getProp(block, "Triggers");
  if (!Array.isArray(triggers)) return [];
  const out: Setter[] = [];
  for (const entry of triggers) {
    if (!isRecord(entry)) continue;
    let trigger = entry;
    const reference = getProp(entry, "Trigger");
    if (typeof reference === "string" && reference) {
      const found = scope.trigger(evaluateText(reference, scope));
      if (!found) continue;
      trigger = { ...found, ...Object.fromEntries(Object.entries(entry).filter(([key]) => key.toLowerCase() !== "trigger")) };
    }
    if (isActive(trigger, scope)) out.push(...settersOf(trigger));
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Components and styles */

/** Replaces `<name>` and `<{name.Rest}>` with component variables (text substitution, like RLT). */
export function substituteComponentVars(value: unknown, vars: Record<string, string>): unknown {
  if (typeof value === "string") {
    if (!value.includes("<")) return value;
    return value
      .replace(/<\{([A-Za-z0-9_]+)(\.[^{}<>]*)\}>/g, (match, name: string, rest: string) => name in vars ? `{${vars[name]}${rest}}` : match)
      .replace(/<([A-Za-z0-9_ ]+)>/g, (match, name: string) => name in vars ? vars[name] : match);
  }
  if (Array.isArray(value)) return value.map((item) => substituteComponentVars(item, vars));
  if (isRecord(value)) {
    const out: RawBlock = {};
    for (const [key, item] of Object.entries(value)) out[key] = substituteComponentVars(item, vars);
    return out;
  }
  return value;
}

const USAGE_ONLY = new Set(["blocktype", "component", "componentoptions", "triggers", "componentname"]);

function expandComponent(block: RawBlock, scope: Scope, depth: number): { block: RawBlock; vars: Record<string, string> } | null {
  const name = evaluateText(getProp(block, "Component"), scope);
  const definition = name ? scope.component(name) : null;
  if (!definition || depth > 30) return null;
  const options = getOptions(block, "ComponentOptions");
  const vars: Record<string, string> = {};
  for (const source of [getOptions(options ?? {}, "Vars"), getOptions(block, "Vars")]) {
    if (source) for (const [key, value] of Object.entries(source)) vars[key] = toText(value);
  }
  const overrides: RawBlock = {};
  for (const setter of activeSetters(block, scope)) {
    if (setter.componentVar) vars[setter.componentVar] = toText(setter.value);
    else if (setter.property) setProp(overrides, setter.property, setter.value);
  }
  const expanded = substituteComponentVars(deepClone(definition), vars) as RawBlock;
  const usage: RawBlock = {};
  for (const [key, value] of Object.entries(block)) if (!USAGE_ONLY.has(key.toLowerCase())) usage[key] = value;
  let merged = mergeDefaults(expanded, usage);
  merged = mergeDefaults(merged, overrides);
  return { block: merged, vars };
}

function applyStyle(block: RawBlock, scope: Scope): RawBlock {
  const reference = getProp(block, "Style");
  if (typeof reference !== "string" || !reference) return block;
  const chain: RawBlock[] = [];
  let name: string | null = evaluateText(reference, scope);
  for (let guard = 0; name && guard < 10; guard++) {
    const style = scope.style(name);
    if (!style) break;
    chain.unshift(style);
    const based = getProp(style, "StyleBasedOn");
    name = typeof based === "string" ? evaluateText(based, scope) : null;
  }
  if (!chain.length) return block;
  let base: RawBlock = {};
  for (const style of chain) {
    const props: RawBlock = {};
    for (const [key, value] of Object.entries(style)) {
      if (!["stylename", "stylebasedon", "blocktype", "items"].includes(key.toLowerCase())) props[key] = value;
    }
    base = mergeDefaults(base, props);
  }
  const vars = scope.allComponentVars();
  if (Object.keys(vars).length) base = substituteComponentVars(base, vars) as RawBlock;
  return mergeDefaults(base, block);
}

export type ResolvedBlock = { block: RawBlock; scope: Scope; type: string };

/** Expands components, applies the style and triggers, and checks RenderIf. */
export function resolveBlock(raw: RawBlock, scope: Scope, depth = 0): ResolvedBlock | null {
  let block = raw;
  let type = String(getProp(block, "BlockType") ?? "").toLowerCase();
  let guard = 0;
  while (type === "component") {
    const expanded = expandComponent(block, scope, depth + guard);
    if (!expanded || ++guard > 20) return null;
    block = expanded.block;
    scope = scope.child({ componentVars: expanded.vars });
    type = String(getProp(block, "BlockType") ?? "").toLowerCase();
  }
  block = applyStyle(block, scope);
  const vars = getOptions(block, "Vars");
  const components = getProp(block, "Components");
  const styles = getProp(block, "Styles");
  let inline: ResourceSet | null = null;
  if (Array.isArray(components) || Array.isArray(styles)) {
    inline = { components: new Map(), styles: new Map(), triggers: new Map(), vars: {}, imagesDir: null };
    for (const item of Array.isArray(components) ? components : []) {
      if (isRecord(item) && typeof item.ComponentName === "string") inline.components.set(item.ComponentName, item);
    }
    for (const item of Array.isArray(styles) ? styles : []) {
      if (isRecord(item) && typeof item.StyleName === "string") inline.styles.set(item.StyleName, item);
    }
  }
  let blockScope = vars || inline ? scope.child({ vars: { ...(vars ?? {}) }, inline }) : scope;
  const setters = activeSetters(block, blockScope);
  if (setters.length) {
    block = { ...block };
    const extraVars: Record<string, unknown> = {};
    for (const setter of setters) {
      if (setter.property) setProp(block, setter.property, setter.value);
      else if (setter.variable) extraVars[setter.variable] = setter.value;
    }
    if (Object.keys(extraVars).length) blockScope = blockScope.child({ vars: extraVars });
  }
  const renderIf = getProp(block, "RenderIf");
  if (renderIf !== undefined && !toBool(evaluate(renderIf, blockScope))) return null;
  return { block, scope: blockScope, type };
}
