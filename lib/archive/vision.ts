import "server-only";

import {
  archiveToolSchema,
  chatCompletionJson,
  claudeToolInput,
  geminiJson,
  geminiRequestBody,
  jsonOnlyInstruction,
  mistralRequestBody,
  parseVisionInput,
  visionPrompt,
  visionRequestBody,
  type VisionMediaType,
  type VisionReading,
} from "./vision-format";
import { cooldownMs, geminiThinkingConfig, isGemma, rankGeminiModels, type GeminiModelInfo } from "./vision-models";

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models";
const MISTRAL_URL = "https://api.mistral.ai/v1/chat/completions";
const DEFAULT_CLAUDE_MODEL = "claude-sonnet-5-5";
const DEFAULT_MISTRAL_MODEL = "mistral-small-latest";
/** Used when Google's model list can't be read. */
const FALLBACK_GEMINI_MODELS = ["gemini-flash-latest", "gemini-2.5-flash", "gemini-flash-lite-latest", "gemini-2.5-flash-lite", "gemma-3-27b-it", "gemma-3-12b-it"];
const CALL_TIMEOUT_MS = 60_000;
/** Routes run for at most 120 s: no new model is started after this. */
const TOTAL_BUDGET_MS = 85_000;
const MODEL_LIST_CACHE_MS = 60 * 60 * 1000;

export class VisionError extends Error {
  constructor(readonly code: "NOT_CONFIGURED" | "INVALID_KEY" | "BUSY" | "UNREADABLE" | "FAILED", message: string) {
    super(message);
  }
}

type Provider =
  | { kind: "gemini"; apiKey: string; model: string }
  | { kind: "mistral"; apiKey: string; model: string }
  | { kind: "claude"; apiKey: string; model: string };

const keys = () => ({
  gemini: process.env.GEMINI_API_KEY?.trim() || null,
  mistral: process.env.MISTRAL_API_KEY?.trim() || null,
  claude: process.env.ANTHROPIC_API_KEY?.trim() || null,
});

export function visionConfigured(): boolean {
  const { gemini, mistral, claude } = keys();
  return Boolean(gemini || mistral || claude);
}

/** Models that hit a limit or failed, skipped until the time stored here (per server instance). */
const cooldowns = new Map<string, number>();
let geminiModelCache: { at: number; models: string[] } | null = null;

async function geminiModels(apiKey: string): Promise<string[]> {
  if (geminiModelCache && Date.now() - geminiModelCache.at < MODEL_LIST_CACHE_MS) return geminiModelCache.models;
  let models: string[] = [];
  try {
    const response = await fetch(`${GEMINI_URL}?pageSize=200`, { headers: { "x-goog-api-key": apiKey }, cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (response.ok) models = rankGeminiModels(((await response.json()) as { models?: GeminiModelInfo[] }).models ?? []);
  } catch {
    // Network problem: use the fixed list below.
  }
  if (!models.length) models = FALLBACK_GEMINI_MODELS;
  const preferred = process.env.GEMINI_VISION_MODEL?.trim();
  if (preferred) models = [preferred, ...models.filter((model) => model !== preferred)];
  geminiModelCache = { at: Date.now(), models };
  return models;
}

/** Free models first (every Gemini/Gemma model has its own daily limit), then Mistral, then paid Claude. */
async function providers(): Promise<Provider[]> {
  const { gemini, mistral, claude } = keys();
  const list: Provider[] = [];
  if (gemini) list.push(...(await geminiModels(gemini)).map((model) => ({ kind: "gemini" as const, apiKey: gemini, model })));
  if (mistral) list.push({ kind: "mistral", apiKey: mistral, model: process.env.MISTRAL_VISION_MODEL?.trim() || DEFAULT_MISTRAL_MODEL });
  if (claude) list.push({ kind: "claude", apiKey: claude, model: process.env.ANTHROPIC_VISION_MODEL?.trim() || DEFAULT_CLAUDE_MODEL });
  return list;
}

type Attempt = { ok: true; value: unknown } | { ok: false; status: number; detail: string };

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<Response | null> {
  try {
    return await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    return null;
  }
}

async function callProvider(provider: Provider, input: { mediaType: VisionMediaType; base64: string; prompt: string; toolSchema?: object; geminiSchema?: object }): Promise<Attempt> {
  const schema = input.toolSchema ?? archiveToolSchema;
  let response: Response | null;
  if (provider.kind === "gemini") {
    const plainJson = isGemma(provider.model);
    const send = (thinkingConfig?: object) => post(
      `${GEMINI_URL}/${encodeURIComponent(provider.model)}:generateContent`,
      { "x-goog-api-key": provider.apiKey },
      geminiRequestBody({ mediaType: input.mediaType, base64: input.base64, prompt: plainJson ? input.prompt + jsonOnlyInstruction(schema) : input.prompt, responseSchema: input.geminiSchema, plainJson, thinkingConfig }),
    );
    const thinking = geminiThinkingConfig(provider.model);
    response = await send(thinking);
    // A model that refuses the thinking setting is asked once more without it, instead of being skipped.
    if (thinking && response?.status === 400) {
      const detail = await response.clone().text().catch(() => "");
      if (/thinking/i.test(detail)) response = await send();
    }
  } else if (provider.kind === "mistral") {
    response = await post(MISTRAL_URL, { authorization: `Bearer ${provider.apiKey}` }, mistralRequestBody({ model: provider.model, mediaType: input.mediaType, base64: input.base64, prompt: input.prompt + jsonOnlyInstruction(schema) }));
  } else {
    response = await post(
      ANTHROPIC_URL,
      { "x-api-key": provider.apiKey, "anthropic-version": "2023-06-01" },
      visionRequestBody({ model: provider.model, mediaType: input.mediaType, base64: input.base64, prompt: input.prompt, toolSchema: input.toolSchema }),
    );
  }
  if (!response) return { ok: false, status: 504, detail: "timeout" };
  if (!response.ok) return { ok: false, status: response.status, detail: (await response.text().catch(() => "")).slice(0, 600) };
  const body = await response.json().catch(() => null);
  const value = provider.kind === "gemini" ? geminiJson(body) : provider.kind === "mistral" ? chatCompletionJson(body) : claudeToolInput(body);
  // An answer without the expected JSON counts like a short failure: the next model may do better.
  return value === null ? { ok: false, status: 502, detail: "no json" } : { ok: true, value };
}

// 401 / an invalid-key message: the whole key is refused. A 403 can be one model only
// (e.g. a paid model on the free tier): then the next model is tried.
const invalidKey = (status: number, detail: string) => status === 401 || /API_KEY_INVALID|API key not valid|invalid.*api.?key|ACCESS_TOKEN_TYPE_UNSUPPORTED/i.test(detail);
/** Short reason from Google's / the provider's error answer, for the admin (never the key). */
const rejectionReason = (status: number, detail: string) => {
  const reason = /"reason":\s*"([A-Z_]+)"/.exec(detail)?.[1] ?? /"status":\s*"([A-Z_]+)"/.exec(detail)?.[1] ?? "";
  return `HTTP ${status}${reason ? ` ${reason}` : ""}`;
};

/**
 * Sends one image with a prompt to the AI and returns the structured answer
 * (still unchecked: the caller validates it). Tries every configured model in
 * turn: when one hits its limit, the next one takes over. Keys never leave the server.
 */
export async function requestVisionJson(input: {
  mediaType: VisionMediaType;
  base64: string;
  prompt: string;
  /** JSON schema for Claude's forced tool (also the format for models without a JSON mode) */
  toolSchema?: object;
  /** Same structure in Gemini's schema format */
  geminiSchema?: object;
}): Promise<unknown> {
  const all = await providers();
  if (!all.length) throw new VisionError("NOT_CONFIGURED", "Die Bilderkennung ist noch nicht eingerichtet (GEMINI_API_KEY fehlt in den Server-Einstellungen).");
  const started = Date.now();
  const rejectedKeys = new Set<Provider["kind"]>();
  let billing = 0;
  let tried = 0;
  let forbidden = 0;
  let lastRejection = "";
  for (const provider of all) {
    const id = `${provider.kind}:${provider.model}`;
    if ((cooldowns.get(id) ?? 0) > Date.now() || rejectedKeys.has(provider.kind)) continue;
    if (tried > 0 && Date.now() - started > TOTAL_BUDGET_MS) break;
    tried += 1;
    const attempt = await callProvider(provider, input);
    if (attempt.ok) return attempt.value;
    if (invalidKey(attempt.status, attempt.detail)) {
      rejectedKeys.add(provider.kind);
      lastRejection = rejectionReason(attempt.status, attempt.detail);
      console.error("[archive-vision] Key rejected.", { provider: provider.kind, model: provider.model, reason: lastRejection });
      continue;
    }
    if (attempt.status === 403) {
      forbidden += 1;
      lastRejection = rejectionReason(attempt.status, attempt.detail);
    }
    if (/credit|billing|balance/i.test(attempt.detail)) billing += 1;
    cooldowns.set(id, Date.now() + cooldownMs(attempt.status, attempt.detail));
    if (attempt.status !== 429 && attempt.status < 500) console.error("[archive-vision] Request rejected.", { model: id, status: attempt.status, detail: attempt.detail.slice(0, 200) });
  }
  if ((rejectedKeys.size && rejectedKeys.size === new Set(all.map((provider) => provider.kind)).size) || (forbidden && forbidden === tried)) {
    throw new VisionError("INVALID_KEY", `Der API-Schlüssel wurde abgelehnt (${lastRejection}). Bitte GEMINI_API_KEY in den Server-Einstellungen prüfen.`);
  }
  if (billing && billing === tried) throw new VisionError("FAILED", "Beim API-Konto ist kein Guthaben/keine Zahlungsmethode hinterlegt.");
  throw new VisionError("BUSY", "Alle kostenlosen KI-Modelle haben gerade ihr Limit erreicht. Kurz warten – es geht automatisch weiter, sobald eins wieder frei ist.");
}

/** Archive: one screenshot → rows for the editable archive table. */
export async function readResultImage(input: {
  mediaType: VisionMediaType;
  base64: string;
  knownDrivers: readonly string[];
  context: string;
}): Promise<VisionReading> {
  const answer = await requestVisionJson({
    mediaType: input.mediaType,
    base64: input.base64,
    prompt: visionPrompt({ knownDrivers: input.knownDrivers, context: input.context }),
  });
  const reading = parseVisionInput(answer);
  if (!reading) throw new VisionError("UNREADABLE", "Auf dem Bild wurden keine Ergebnisse erkannt.");
  return reading;
}
