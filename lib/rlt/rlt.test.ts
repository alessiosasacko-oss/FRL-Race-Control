import assert from "node:assert/strict";
import test from "node:test";
import { parseLenientJson } from "./json";
import { evaluate, evaluateText, type ExpressionScope } from "./expressions";
import { Scope, resolveBlock, substituteComponentVars, type RenderContext } from "./blocks";
import { arrange, buildNode, collectDrawOps, measure, parseColor, type TextMeasurer } from "./layout";
import { emptyResources } from "./theme";
import sharp from "sharp";
import { logoColour, normalizeTeamLogo } from "./frl/logos";
import { pointsValue, readableOn, teamSecondaryColour, teamTextColour, rltCircuit, rltTeamUniqueId, rltTiming } from "./frl/race-session";

function scope(vars: Record<string, unknown>, data: Record<string, unknown> = {}, strings: Record<string, string> = {}): ExpressionScope {
  return {
    root: (name) => name in data ? { found: true, value: data[name] } : { found: false, value: null },
    variable: (name) => name in vars ? { found: true, value: vars[name] } : { found: false, value: null },
    localize: (key) => strings[key],
  };
}

test("theme JSON with comments and trailing commas parses", () => {
  assert.deepEqual(parseLenientJson("\uFEFF{ // note\n \"a\": [1, 2,], /* x */ \"b\": \"http://x\", }"), { a: [1, 2], b: "http://x" });
});

test("nested expressions resolve innermost first, variables can hold paths", () => {
  const s = scope({ Type: "Season.LineupsBasedType", Teams: "Team" }, { Season: { LineupsBasedType: "Teams" }, Item: { Team: { Name: "Ferrari" } } });
  assert.equal(evaluate("{Item.{{{Type}}}.Name}", s), "Ferrari");
  assert.equal(evaluateText("{Item.{{{Type}}}.Name, Converter=StringToUpperString} GP", s), "FERRARI GP");
});

test("converters, parameters with nested expressions and typed results", () => {
  const s = scope({ g6: 20, g7: 1 }, { Item: { Position: 20, Points: 0 } });
  assert.equal(evaluate("{Item.Position, Converter=NumberEquals, Parameter={g6, Converter=NumberAdd, Parameter={g7, Converter=NumberSubtract, Parameter=1}}}", s), true);
  assert.equal(evaluate("{g6}", s), 20);
  assert.equal(evaluate("{Item.Points, Converter=NumberZeroToEmpty}", s), "");
  assert.equal(evaluate("{x, Converter=StringEquals, Parameter=race}", scope({ x: "Race" })), true, "string compare ignores case");
});

test("localisation keys work in text and inside expressions; data text is never re-evaluated", () => {
  const s = scope({ FerrariOfficialLineUpFG: "FFF200" }, { Item: { Team: { Name: "Ferrari" }, Driver: { Name: "[FRL] {Max}" } } }, { "BAKU GRAND PRIX": "GROßER PREIS VON ASERBAIDSCHAN" });
  assert.equal(evaluate("{[{Item.Team.Name}OfficialLineUpFG]}", s), "FFF200");
  assert.equal(evaluateText("[{x, Converter=StringToUpperString} GRAND PRIX]", scope({ x: "Baku" }, {}, { "BAKU GRAND PRIX": "GROßER PREIS VON ASERBAIDSCHAN" })), "GROßER PREIS VON ASERBAIDSCHAN");
  assert.equal(evaluateText("[UNKNOWN KEY]", s), "UNKNOWN KEY");
  assert.equal(evaluateText("P: {Item.Driver.Name}", s), "P: [FRL] {Max}");
  assert.equal(evaluateText("//{literal//}", s), "{literal}");
});

test("upper-casing keeps ß like .NET", () => {
  assert.equal(evaluateText("{x, Converter=StringToUpperString}", scope({ x: "Großer Preis" })), "GROßER PREIS");
});

test("component variables are substituted as text, including the dot trick", () => {
  const out = substituteComponentVars({ Source: "<{data.Value}>", Fg: "<fg>", Keep: "<missing>" }, { data: "Item.Value0", fg: "{White}" });
  assert.deepEqual(out, { Source: "{Item.Value0.Value}", Fg: "{White}", Keep: "<missing>" });
});

function context(data: Record<string, unknown>, components: Record<string, unknown> = {}): RenderContext {
  const resources = emptyResources();
  for (const [name, value] of Object.entries(components)) resources.components.set(name, value as Record<string, unknown>);
  resources.triggers.set("Shared", { Condition: "{flag}", Property: "Foreground", Value: "FF0000" });
  return { globals: { White: "FFFFFF", flag: true }, levelVars: [], localizationVars: {}, publicProperties: {}, strings: {}, data, resources: [resources] };
}

test("triggers: (Condition OR ConditionOr) AND ConditionAnd, external triggers and RenderIf", () => {
  const s = new Scope(context({}));
  const block = { BlockType: "text", Source: "a", Triggers: [
    { Condition: false, ConditionOr: true, ConditionAnd: true, Property: "Source", Value: "b" },
    { Condition: true, ConditionAnd: false, Property: "Source", Value: "c" },
    { Trigger: "Shared" },
  ] };
  const resolved = resolveBlock(block, s)!;
  assert.equal(resolved.block.Source, "b");
  assert.equal(resolved.block.Foreground, "FF0000");
  assert.equal(resolveBlock({ BlockType: "text", RenderIf: "{nope}" }, s), null);
  assert.equal(resolveBlock({ BlockType: "text", RenderIf: "false" }, s), null);
});

test("component usage: ComponentVar triggers, property overrides on the root", () => {
  const s = new Scope(context({ Item: { Fast: true } }, { Col: { BlockType: "text", Source: "<source>", Foreground: "<fg>" } }));
  const resolved = resolveBlock({ BlockType: "component", Component: "Col", MarginTop: 4, ComponentOptions: { Vars: { source: "x", fg: "000000" } },
    Triggers: [{ Condition: "{Item.Fast}", ComponentVar: "fg", Value: "B039E1" }, { Condition: true, Property: "Opacity", Value: 0 }] }, s)!;
  assert.equal(resolved.type, "text");
  assert.equal(resolved.block.Source, "x");
  assert.equal(resolved.block.Foreground, "B039E1");
  assert.equal(resolved.block.MarginTop, 4);
  assert.equal(resolved.block.Opacity, 0);
});

const fixedText: TextMeasurer = { measure: (_font, size, text) => text ? { width: text.length * size / 2, ascent: size * 0.8, descent: size * 0.2, baseline: size * 0.8 } : { width: 0, ascent: 0, descent: 0, baseline: 0 } };
const noImages = { size: () => null };

test("stacks run horizontally by default; Width/Height are content sizes, padding is added", () => {
  const s = new Scope(context({}));
  const node = buildNode({ BlockType: "stack", Spacing: 10, Items: [
    { BlockType: "text", Source: "ab", FontSize: 20, Padding: "5" },
    { BlockType: "shape", Width: 40, Height: 30, Padding: "12, 4", ShapeOptions: { Fill: "FF0000" } },
  ] }, s, { text: fixedText, dirs: [] })!;
  measure(node, noImages);
  assert.equal(node.desiredW, (20 + 10) + 10 + (40 + 24));
  assert.equal(node.desiredH, 38);
  arrange(node, 0, 0, 500, 500);
  assert.equal(node.children[1].x, 40);
  const ops = collectDrawOps(node, noImages);
  assert.ok(ops.some((op) => op.kind === "rect" && op.w === 40 && op.x === 52));
});

test("item stacks filter, order and limit collections; tables drop empty headers", () => {
  const drivers = [{ Name: "C", Pos: 3, Fast: false }, { Name: "A", Pos: 1, Fast: true }, { Name: "B", Pos: 2, Fast: false }];
  const s = new Scope(context({ Session: { Drivers: drivers } }));
  const stack = buildNode({ BlockType: "itemstack", Orientation: "Vertical", ItemStackOptions: { ItemSource: "{Session.Drivers}", OrderBy: "Pos", IndexStart: 1, Limit: 1, ItemTemplate: { BlockType: "text", Source: "{Item.Name}{ItemIndex}" } } }, s, { text: fixedText, dirs: [] })!;
  assert.deepEqual(stack.children.map((child) => child.text), ["B0"]);
  const filtered = buildNode({ BlockType: "itemstack", ItemStackOptions: { ItemSource: "{Session.Drivers}", FilterMember: "Fast", FilterMemberValue: "True", ItemTemplate: { BlockType: "text", Source: "{Item.Name}" } } }, s, { text: fixedText, dirs: [] })!;
  assert.deepEqual(filtered.children.map((child) => child.text), ["A"]);
  const table = buildNode({ BlockType: "table", TableOptions: { ItemsSource: "{Session.Drivers}", RowSpacing: 5, HeaderTemplate: { BlockType: "text" }, Columns: [
    { Header: "", Template: { BlockType: "text", Source: "{Item.Name}", FontSize: 10 } },
    { Header: "[X]", Template: { BlockType: "text", RenderIf: false, Source: "x" } },
  ] } }, s, { text: fixedText, dirs: [] })!;
  measure(table, noImages);
  assert.equal(table.table!.rows[0].length, 1, "a column that never renders disappears");
  assert.equal(table.desiredH, 3 * 10 + 3 * 5, "empty header text takes no height");
});

test("colours: RRGGBB, AARRGGBB and R,G,B", () => {
  assert.equal(parseColor("B039E1"), "rgba(176,57,225,1)");
  assert.equal(parseColor("#80FF0000"), "rgba(255,0,0,0.502)");
  assert.equal(parseColor("10, 15, 20"), "rgba(10,15,20,1.000)");
  assert.equal(parseColor(""), null);
});

test("FRL data: RLT timing, points values and circuit names", () => {
  assert.equal(rltTiming(5_504_742), "1:31:44.742");
  assert.equal(rltTiming(92_608), "1:32.608");
  assert.equal(rltTiming(4_123), "4.123");
  assert.equal(rltTiming(null), "");
  assert.equal(String(pointsValue(0)), "");
  assert.equal(pointsValue(12.5).StringValue, "12.5");
  assert.equal(rltCircuit("AZ", "Baku City Circuit").circuit, "Baku");
  assert.equal(rltCircuit("US", "Miami International Autodrome").circuit, "Miami");
  assert.equal(rltCircuit("IT", "Autodromo Enzo e Dino Ferrari").circuit, "Imola");
});

test("theme archives: deflated entries, theme root and unsafe paths", async () => {
  const { deflateRawSync } = await import("node:zlib");
  const { readZip, themeRoot } = await import("./unzip");
  const entry = (name: string, content: string) => {
    const data = Buffer.from(content);
    const packed = deflateRawSync(data);
    const nameBytes = Buffer.from(name);
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBytes.length, 26);
    return { name: nameBytes, packed, size: data.length, local };
  };
  const build = (files: Array<[string, string]>) => {
    const parts: Buffer[] = []; const central: Buffer[] = []; let offset = 0;
    for (const [name, content] of files) {
      const e = entry(name, content);
      const header = Buffer.alloc(46); header.writeUInt32LE(0x02014b50, 0); header.writeUInt16LE(8, 10); header.writeUInt32LE(e.packed.length, 20); header.writeUInt32LE(e.size, 24); header.writeUInt16LE(e.name.length, 28); header.writeUInt32LE(offset, 42);
      parts.push(e.local, e.name, e.packed); central.push(header, e.name); offset += 30 + e.name.length + e.packed.length;
    }
    const dir = Buffer.concat(central); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
    return Buffer.concat([...parts, dir, end]);
  };
  const entries = readZip(build([["Theme 1/theme_description.json", "{\"Name\":\"X\"}"], ["Theme 1/layouts/a/layout_description.json", "{}"], ["__MACOSX/x", ""]]));
  assert.deepEqual(entries.map((e) => e.name), ["Theme 1/theme_description.json", "Theme 1/layouts/a/layout_description.json"]);
  assert.equal(entries[0].data.toString(), "{\"Name\":\"X\"}");
  assert.equal(themeRoot(entries), "Theme 1");
  assert.throws(() => readZip(build([["../evil.json", "x"]])), /RLT_ZIP_UNSAFE_PATH/);
});

test("tables expand multi-columns: one column per header item, cells from the row's list", () => {
  const s = new Scope(context({ Standings: { Events: [{ Code: "BH" }, { Code: "SA" }, { Code: "AU" }], Drivers: [{ Name: "A", Events: [{ P: "1" }, { P: "DNF" }, { P: "3" }] }] } }));
  const table = buildNode({ BlockType: "table", TableOptions: { ItemsSource: "{Standings.Drivers}", Columns: [
    { Template: { BlockType: "text", Source: "{Item.Name}" } },
    { MultiColumnHeadersSource: "{Standings.Events}", MultiColumnItemsSource: "{Item.Events}", MultiColumnLimit: 2,
      MultiColumnHeaderTemplate: { BlockType: "text", Source: "{Item.Code}" }, Template: { BlockType: "text", Source: "{Item.P}/{ParentItem.Name}" } },
  ] } }, s, { text: fixedText, dirs: [] })!;
  assert.deepEqual(table.table!.header!.map((cell) => cell?.text ?? null), [null, "BH", "SA"]);
  assert.deepEqual(table.table!.rows[0].map((cell) => cell?.text), ["A", "1/A", "DNF/A"]);
});

test("rotated text keeps its layout size and is drawn rotated into its top-left corner", () => {
  const s = new Scope(context({}));
  const node = buildNode({ BlockType: "canvas", Width: 300, Height: 300, Items: [
    { BlockType: "text", Source: "abcd", FontSize: 20, TextOptions: { Rotation: -90 } },
  ] }, s, { text: fixedText, dirs: [] })!;
  measure(node, noImages);
  arrange(node, 0, 0, 300, 300);
  const text = collectDrawOps(node, noImages).find((op) => op.kind === "text");
  assert.ok(text && text.kind === "text");
  assert.equal(node.children[0].desiredW, 40);
  assert.deepEqual([text.x, text.y, Math.round(text.w), Math.round(text.h)], [0, 0, Math.round(node.children[0].desiredH), 40]);
  assert.match(text.transform ?? "", /rotate\(-90,0,0\)/);
});

test("team ids: team names win over engine names, always the 2026 grid", () => {
  assert.equal(rltTeamUniqueId("Cadillac Ferrari"), "cadillac.2026");
  assert.equal(rltTeamUniqueId("Haas Ferrari"), "haas.2026");
  assert.equal(rltTeamUniqueId("Williams Mercedes"), "williams.2026");
  assert.equal(rltTeamUniqueId("Scuderia Ferrari"), "ferrari.2026");
});

test("text colour on team colours: black or white by contrast", () => {
  assert.equal(readableOn("#FF8000"), "#000000");
  assert.equal(readableOn("#27F4D2"), "#000000");
  assert.equal(readableOn("#1E41FF"), "#FFFFFF");
  assert.equal(readableOn("#0A1E3C"), "#FFFFFF");
  assert.equal(readableOn("kein"), "#FFFFFF");
});

test("PositionZ orders siblings: a negative Z is painted behind", () => {
  const s = new Scope(context({}));
  const node = buildNode({ BlockType: "canvas", Width: 200, Height: 100, Items: [
    { BlockType: "text", Source: "Signature", FontSize: 20 },
    { BlockType: "text", Source: "SURNAME", FontSize: 40, PositionY: 20, PositionZ: -1 },
  ] }, s, { text: fixedText, dirs: [] })!;
  measure(node, noImages);
  arrange(node, 0, 0, 200, 100);
  const texts = collectDrawOps(node, noImages).flatMap((op) => op.kind === "text" ? [op.text] : []);
  assert.deepEqual(texts, ["SURNAME", "Signature"]);
});

test("team text colour like RLT: black on Ferrari/McLaren/Mercedes, white on Red Bull/Alpine/Audi", () => {
  assert.equal(teamTextColour("#E8002D"), "#000000");
  assert.equal(teamTextColour("#FF8000"), "#000000");
  assert.equal(teamTextColour("#27F4D2"), "#000000");
  assert.equal(teamTextColour("#B6BABD"), "#000000");
  assert.equal(teamTextColour("#3671C6"), "#FFFFFF");
  assert.equal(teamTextColour("#0093CC"), "#FFFFFF");
  assert.equal(teamTextColour("#BB0A30"), "#FFFFFF");
});

test("second team colour: Ferrari yellow, others a brighter, warmer shade", () => {
  assert.equal(teamSecondaryColour("#E8002D", "Scuderia Ferrari"), "#FFC800");
  assert.equal(teamSecondaryColour("#FF8000", "McLaren"), "#FFD34D");
  assert.equal(teamSecondaryColour("kein", "Team"), "kein");
});

test("team logos: wide logos fit a square canvas, solid backgrounds are cut away", async () => {
  const alphaBox = async (png: Buffer) => {
    const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let minX = info.width, minY = info.height, maxX = -1, maxY = -1;
    for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 4 + 3] > 20) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    return { width: info.width, height: info.height, w: maxX - minX + 1, h: maxY - minY + 1 };
  };
  // A wide orange swoosh with empty margins.
  const wide = await sharp({ create: { width: 600, height: 200, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: await sharp({ create: { width: 400, height: 100, channels: 4, background: { r: 255, g: 128, b: 0, alpha: 1 } } }).png().toBuffer(), left: 100, top: 50 }])
    .png().toBuffer();
  const a = await alphaBox((await normalizeTeamLogo(wide))!);
  assert.deepEqual([a.width, a.height, a.w], [512, 512, 461]);
  // A white emblem on a black square.
  const boxed = await sharp({ create: { width: 300, height: 300, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } } })
    .composite([{ input: await sharp({ create: { width: 100, height: 100, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } }).png().toBuffer(), left: 100, top: 100 }])
    .png().toBuffer();
  const normalised = (await normalizeTeamLogo(boxed))!;
  const b = await alphaBox(normalised);
  assert.ok(b.w === b.h && b.h <= Math.round(512 * 0.82) + 1, `square emblem, got ${b.w}×${b.h}`);
  const colour = await logoColour(normalised);
  assert.ok(colour && colour.r > 240 && colour.uniform > 0.9 && colour.transparent > 0.2);
});
