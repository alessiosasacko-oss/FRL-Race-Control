/**
 * Which free Gemini-API models can read result screenshots, best first.
 * Every model has its own free daily limit, so the app moves on to the next one
 * when a limit is reached. Pure functions, tested.
 */

export type GeminiModelInfo = { name?: string; supportedGenerationMethods?: string[] };

const SKIP = /(embed|aqa|tts|image|live|audio|native|computer|robotics|veo|imagen|learnlm|nano|banana|thinking|search|deep-research|gemma-3n|-1b)/;

/** "models/gemini-3.5-flash" → { id, family, version, preview }, or null if it can't read images. */
export function describeGeminiModel(raw: string): { id: string; family: number; version: number; preview: boolean } | null {
  const id = raw.replace(/^models\//, "");
  if (SKIP.test(id)) return null;
  const gemini = /^gemini-(\d+(?:\.\d+)?)-(flash-lite|flash|pro)\b/.exec(id);
  if (gemini) {
    const family = gemini[2] === "flash" ? 0 : gemini[2] === "flash-lite" ? 1 : 2;
    return { id, family, version: Number(gemini[1]), preview: /preview|exp/.test(id) };
  }
  const gemma = /^gemma-(\d+)-(\d+)b/.exec(id);
  if (gemma && Number(gemma[2]) >= 4) return { id, family: 3, version: Number(gemma[1]) * 100 + Number(gemma[2]), preview: false };
  return null;
}

/** Flash, then Flash-Lite, then Pro, then Gemma; newest version and stable releases first. */
export function rankGeminiModels(models: readonly GeminiModelInfo[], max = 10): string[] {
  return models
    .filter((model) => !model.supportedGenerationMethods || model.supportedGenerationMethods.includes("generateContent"))
    .map((model) => describeGeminiModel(model.name ?? ""))
    .filter((model): model is NonNullable<typeof model> => model !== null)
    .sort((a, b) => a.family - b.family || b.version - a.version || Number(a.preview) - Number(b.preview) || a.id.localeCompare(b.id))
    .map((model) => model.id)
    .filter((id, index, all) => all.indexOf(id) === index)
    .slice(0, max);
}

/** Gemma has no JSON mode in the Gemini API: the format goes into the prompt. */
export function isGemma(model: string): boolean {
  return /^gemma-/.test(model);
}

/** How long a model is skipped after an error: a used-up daily quota until the next day, otherwise about a minute. */
export function cooldownMs(status: number, detail: string): number {
  if (status === 404 || (status === 400 && /not (found|supported)|does not support|invalid.*model/i.test(detail))) return 24 * 60 * 60 * 1000;
  if (status === 429 && /per ?day|PerDay|daily/i.test(detail)) return 6 * 60 * 60 * 1000;
  if (status === 429) return 65 * 1000;
  return 30 * 1000;
}

/**
 * Thinking switched off as far as the model allows: reading a results table needs no reasoning,
 * and the newer Flash models otherwise think for 20–40 s per image. Gemini 2.5 Flash / Flash-Lite
 * take a token budget (0 = off), Gemini 3+ Flash / Flash-Lite and the "-latest" aliases a level
 * ("minimal"). Pro and Gemma get nothing (thinking can't be switched off there).
 */
export function geminiThinkingConfig(model: string): { thinkingBudget: number } | { thinkingLevel: "minimal" } | undefined {
  const id = model.replace(/^models\//, "");
  if (/^gemini-flash(-lite)?-latest$/.test(id)) return { thinkingLevel: "minimal" };
  const match = /^gemini-(\d+(?:\.\d+)?)-(flash-lite|flash)\b/.exec(id);
  if (!match) return undefined;
  return Number(match[1]) >= 3 ? { thinkingLevel: "minimal" } : Number(match[1]) >= 2.5 ? { thinkingBudget: 0 } : undefined;
}
