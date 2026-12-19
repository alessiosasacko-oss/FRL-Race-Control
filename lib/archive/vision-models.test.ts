import { test } from "node:test";
import assert from "node:assert/strict";
import { cooldownMs, describeGeminiModel, isGemma, rankGeminiModels } from "./vision-models";

test("only image-capable models, best first", () => {
  const ranked = rankGeminiModels([
    { name: "models/gemma-3-27b-it", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-3.5-flash-lite", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-3.5-flash", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-3.6-flash-preview", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-3.1-pro-preview", supportedGenerationMethods: ["generateContent"] },
    { name: "models/text-embedding-004", supportedGenerationMethods: ["embedContent"] },
    { name: "models/gemini-2.5-flash-preview-tts", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemma-3-1b-it", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-3.1-flash-image", supportedGenerationMethods: ["generateContent"] },
  ]);
  assert.deepEqual(ranked, ["gemini-3.6-flash-preview", "gemini-3.5-flash", "gemini-2.5-flash", "gemini-3.5-flash-lite", "gemini-3.1-pro-preview", "gemma-3-27b-it"]);
  assert.equal(describeGeminiModel("models/gemma-3n-e4b-it"), null);
  assert.equal(isGemma("gemma-3-27b-it"), true);
  assert.equal(isGemma("gemini-3.5-flash"), false);
});

test("cooldowns: daily quota long, minute quota short, missing model a day", () => {
  assert.equal(cooldownMs(429, "Quota exceeded for metric: GenerateRequestsPerDayPerProjectPerModel-FreeTier"), 6 * 3600 * 1000);
  assert.equal(cooldownMs(429, "GenerateRequestsPerMinutePerProjectPerModel"), 65 * 1000);
  assert.equal(cooldownMs(404, "models/gemini-2.5-flash is not found"), 24 * 3600 * 1000);
  assert.equal(cooldownMs(503, "overloaded"), 30 * 1000);
});

test("thinking is switched off where the model allows it", async () => {
  const { geminiThinkingConfig } = await import("./vision-models");
  assert.deepEqual(geminiThinkingConfig("gemini-2.5-flash"), { thinkingBudget: 0 });
  assert.deepEqual(geminiThinkingConfig("models/gemini-2.5-flash-lite"), { thinkingBudget: 0 });
  assert.deepEqual(geminiThinkingConfig("gemini-3.5-flash"), { thinkingLevel: "minimal" });
  assert.deepEqual(geminiThinkingConfig("gemini-flash-latest"), { thinkingLevel: "minimal" });
  assert.equal(geminiThinkingConfig("gemini-2.5-pro"), undefined);
  assert.equal(geminiThinkingConfig("gemma-3-27b-it"), undefined);
  assert.equal(geminiThinkingConfig("gemini-2.0-flash"), undefined);
});
