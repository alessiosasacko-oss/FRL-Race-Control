import assert from "node:assert/strict";
import test from "node:test";
import { emptyArchiveRow } from "./rows";
import { mergeVisionReading, parseVisionResponse, visionRequestBody, VISION_TOOL_NAME } from "./vision-format";

const answer = (input: unknown) => ({ content: [{ type: "text", text: "ok" }, { type: "tool_use", name: VISION_TOOL_NAME, input }] });
const target = { season: "Saison 2", league: "F1", round: "4", race: "" };

test("the request forces the structured tool and carries the image", () => {
  const body = visionRequestBody({ model: "m", mediaType: "image/jpeg", base64: "QUJD", prompt: "p" });
  assert.deepEqual(body.tool_choice, { type: "tool", name: VISION_TOOL_NAME });
  assert.equal(body.messages[0].content[0].type, "image");
});

test("answers are checked instead of trusted", () => {
  assert.equal(parseVisionResponse({}), null);
  assert.equal(parseVisionResponse({ content: [{ type: "text" }] }), null);
  const reading = parseVisionResponse(answer({
    kind: "weird",
    raceName: " Monza ",
    rows: [
      { position: 1, driver: "Max", team: "Ferrari", fastestLap: true, points: 26, uncertain: false },
      { position: "DNF", driver: "  ", fastestLap: false, uncertain: false },
      { position: "??", driver: "Anna", points: 999, fastestLap: false, uncertain: false },
    ],
  }));
  assert.ok(reading);
  assert.equal(reading.kind, "race");
  assert.equal(reading.raceName, "Monza");
  assert.equal(reading.rows.length, 2);
  assert.equal(reading.rows[0].points, "26");
  assert.equal(reading.rows[1].points, "");
  assert.equal(reading.rows[1].uncertain, true);
});

test("a race screenshot replaces the rows of that round and keeps an earlier pole", () => {
  const existing = [
    emptyArchiveRow({ ...target, position: "1", driver: "Old", pole: true }),
    emptyArchiveRow({ ...target, round: "3", position: "1", driver: "Keep" }),
  ];
  const merged = mergeVisionReading(existing, {
    kind: "race",
    raceName: "Monza",
    rows: [{ position: "1", driver: "old", team: "", fastestLap: false, points: "", uncertain: false }, { position: "2", driver: "Anna", team: "", fastestLap: true, points: "", uncertain: true }],
  }, target);
  assert.equal(merged.added, 2);
  assert.deepEqual(merged.rows.map((row) => row.driver), ["Keep", "old", "Anna"]);
  assert.equal(merged.rows[1].pole, true);
  assert.equal(merged.rows[1].race, "Monza");
  assert.match(merged.note, /1 unsicher/);
});

test("a qualifying screenshot only sets the pole of the same round", () => {
  const rows = [emptyArchiveRow({ ...target, position: "1", driver: "Max" }), emptyArchiveRow({ ...target, position: "2", driver: "Anna" })];
  const merged = mergeVisionReading(rows, { kind: "qualifying", raceName: null, rows: [{ position: "1", driver: "anna", team: "", fastestLap: false, points: "", uncertain: false }] }, target);
  assert.equal(merged.added, 0);
  assert.deepEqual(merged.rows.map((row) => row.pole), [false, true]);
  assert.equal(mergeVisionReading(rows, { kind: "other", raceName: null, rows: [] }, target).rows.length, 2);
});

test("the free Gemini answer (JSON text) is read the same way", async () => {
  const { geminiRequestBody, parseGeminiResponse } = await import("./vision-format");
  const body = geminiRequestBody({ mediaType: "image/png", base64: "QUJD", prompt: "p" });
  assert.equal(body.generationConfig.responseMimeType, "application/json");
  assert.equal(body.contents[0].parts[0].inline_data?.mime_type, "image/png");
  const json = JSON.stringify({ kind: "qualifying", raceName: null, rows: [{ position: "1", driver: "Max", fastestLap: false, uncertain: false }] });
  const reading = parseGeminiResponse({ candidates: [{ content: { parts: [{ text: "```json\n" + json + "\n```" }] } }] });
  assert.equal(reading?.kind, "qualifying");
  assert.equal(reading?.rows[0].driver, "Max");
  assert.equal(parseGeminiResponse({ candidates: [{ content: { parts: [{ text: "not json" }] } }] }), null);
  assert.equal(parseGeminiResponse({}), null);
});

test("JSON is found in chatty or fenced answers (Gemma, Mistral)", async () => {
  const { jsonFromText, chatCompletionJson, geminiRequestBody } = await import("./vision-format");
  assert.deepEqual(jsonFromText("Hier ist das Ergebnis:\n```json\n{\"kind\":\"race\",\"rows\":[]}\n```"), { kind: "race", rows: [] });
  assert.deepEqual(jsonFromText("Sure! {\"kind\":\"other\",\"rows\":[]} Hope this helps."), { kind: "other", rows: [] });
  assert.equal(jsonFromText("no json here"), null);
  assert.deepEqual(chatCompletionJson({ choices: [{ message: { content: "{\"kind\":\"race\",\"rows\":[]}" } }] }), { kind: "race", rows: [] });
  const plain = geminiRequestBody({ mediaType: "image/jpeg", base64: "AA", prompt: "p", plainJson: true });
  assert.deepEqual(plain.generationConfig, { temperature: 0 });
});
