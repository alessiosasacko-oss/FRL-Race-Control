import "server-only";

import {
  claudeToolInput,
  geminiJson,
  geminiRequestBody,
  parseVisionInput,
  visionPrompt,
  visionRequestBody,
  type VisionMediaType,
  type VisionReading,
} from "./vision-format";

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_CLAUDE_MODEL = "claude-sonnet-5-5";
const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const TIMEOUT_MS = 90_000;

export class VisionError extends Error {
  constructor(readonly code: "NOT_CONFIGURED" | "INVALID_KEY" | "BUSY" | "UNREADABLE" | "FAILED", message: string) {
    super(message);
  }
}

type Provider = { kind: "gemini" | "claude"; apiKey: string; model: string };

/** Free Google Gemini key wins; otherwise Claude (paid). */
function provider(): Provider | null {
  const gemini = process.env.GEMINI_API_KEY?.trim();
  if (gemini) return { kind: "gemini", apiKey: gemini, model: process.env.GEMINI_VISION_MODEL?.trim() || DEFAULT_GEMINI_MODEL };
  const claude = process.env.ANTHROPIC_API_KEY?.trim();
  if (claude) return { kind: "claude", apiKey: claude, model: process.env.ANTHROPIC_VISION_MODEL?.trim() || DEFAULT_CLAUDE_MODEL };
  return null;
}

export function visionConfigured(): boolean {
  return provider() !== null;
}

async function send(url: string, headers: Record<string, string>, body: unknown): Promise<Response> {
  try {
    return await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new VisionError("BUSY", "Die Bilderkennung hat nicht rechtzeitig geantwortet. Bitte nochmal versuchen.");
  }
}

async function checkStatus(response: Response, kind: Provider["kind"]) {
  if (response.ok) return;
  const detail = await response.text().catch(() => "");
  if (response.status === 401 || response.status === 403 || /API_KEY_INVALID|API key not valid/i.test(detail)) {
    throw new VisionError("INVALID_KEY", "Der API-Schlüssel wurde abgelehnt. Bitte in Vercel prüfen.");
  }
  if (response.status === 429) {
    throw new VisionError("BUSY", kind === "gemini"
      ? "Das kostenlose Gemini-Limit ist gerade erreicht. Kurz warten (ca. 1 Minute) und nochmal versuchen."
      : "Die Bilderkennung ist gerade ausgelastet. Bitte gleich nochmal versuchen.");
  }
  if (response.status === 529 || response.status >= 500) throw new VisionError("BUSY", "Die Bilderkennung ist gerade ausgelastet. Bitte gleich nochmal versuchen.");
  console.error("[archive-vision] Request rejected.", { provider: kind, status: response.status, detail: detail.slice(0, 300) });
  if (/credit|billing|balance/i.test(detail)) throw new VisionError("FAILED", "Beim API-Konto ist kein Guthaben/keine Zahlungsmethode hinterlegt.");
  throw new VisionError("FAILED", "Das Bild konnte nicht gelesen werden.");
}

/**
 * Sends one image with a prompt to the configured AI and returns the structured answer
 * (still unchecked: the caller validates it). The key never leaves the server.
 */
export async function requestVisionJson(input: {
  mediaType: VisionMediaType;
  base64: string;
  prompt: string;
  /** JSON schema for Claude's forced tool */
  toolSchema?: object;
  /** Same structure in Gemini's schema format */
  geminiSchema?: object;
}): Promise<unknown> {
  const active = provider();
  if (!active) throw new VisionError("NOT_CONFIGURED", "Die Bilderkennung ist noch nicht eingerichtet (GEMINI_API_KEY fehlt in Vercel).");
  if (active.kind === "gemini") {
    const response = await send(
      `${GEMINI_URL}/${encodeURIComponent(active.model)}:generateContent`,
      { "x-goog-api-key": active.apiKey },
      geminiRequestBody({ mediaType: input.mediaType, base64: input.base64, prompt: input.prompt, responseSchema: input.geminiSchema }),
    );
    await checkStatus(response, "gemini");
    return geminiJson(await response.json().catch(() => null));
  }
  const response = await send(
    ANTHROPIC_URL,
    { "x-api-key": active.apiKey, "anthropic-version": "2023-06-01" },
    visionRequestBody({ model: active.model, mediaType: input.mediaType, base64: input.base64, prompt: input.prompt, toolSchema: input.toolSchema }),
  );
  await checkStatus(response, "claude");
  return claudeToolInput(await response.json().catch(() => null));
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
