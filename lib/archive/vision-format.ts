/**
 * Image recognition of result screenshots: request body and answer handling.
 * Pure functions (no network) so they can be tested.
 */

import { emptyArchiveRow, parseArchivePosition, type ArchiveRowDraft } from "./rows";

export const VISION_TOOL_NAME = "record_results";
export const VISION_MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type VisionMediaType = (typeof VISION_MEDIA_TYPES)[number];
/** Anthropic accepts at most 5 MB per image; the browser shrinks screenshots well below that. */
export const VISION_MAX_BASE64_LENGTH = Math.floor((5 * 1024 * 1024 * 4) / 3);

export type VisionKind = "race" | "sprint" | "qualifying" | "other";

export type VisionReading = {
  kind: VisionKind;
  raceName: string | null;
  rows: { position: string; driver: string; team: string; fastestLap: boolean; points: string; uncertain: boolean }[];
};

export const archiveToolSchema = {
  type: "object",
  properties: {
    kind: {
      type: "string",
      enum: ["race", "sprint", "qualifying", "other"],
      description: "race = main race result, sprint = sprint race, qualifying = qualifying/lap times, other = not a result screen.",
    },
    raceName: { type: ["string", "null"], description: "Grand Prix / track name if it is visible, otherwise null." },
    rows: {
      type: "array",
      description: "Every driver row in the order shown, top to bottom. Never invent rows.",
      items: {
        type: "object",
        properties: {
          position: { type: "string", description: "Finishing position as a number (\"1\"), or DNF, DNS or DSQ." },
          driver: { type: "string", description: "Driver name / gamertag exactly as shown, or the matching known name." },
          team: { type: ["string", "null"], description: "Team name as shown, or null." },
          fastestLap: { type: "boolean", description: "true only for the driver marked with the fastest lap (purple time or icon)." },
          points: { type: ["number", "null"], description: "Points if a points column is visible, otherwise null." },
          uncertain: { type: "boolean", description: "true if the name or position was hard to read." },
        },
        required: ["position", "driver", "fastestLap", "uncertain"],
      },
    },
  },
  required: ["kind", "rows"],
} as const;

export function visionPrompt(input: { knownDrivers: readonly string[]; context: string }): string {
  const known = input.knownDrivers.length
    ? `\n\nKnown driver names of this league (use exactly this spelling when a row clearly matches one of them, otherwise keep the name as shown):\n${input.knownDrivers.join(" | ")}`
    : "";
  return [
    "This screenshot is a result screen from an F1 video game league (FRL).",
    `Context: ${input.context}.`,
    "Read every driver row and record it with the tool. Rules:",
    "- position: the finishing position number. Retired / DNF / \"Ausgeschieden\" → DNF, did not start → DNS, disqualified → DSQ.",
    "- Keep the order of the screen. Do not invent, merge or skip drivers.",
    "- fastestLap: only the one driver marked with the fastest lap.",
    "- points: only if the screen shows a points column; otherwise null.",
    "- If this is a qualifying screen, set kind to qualifying (the position is the grid position).",
    "- If the image is not a result screen, set kind to other and return no rows.",
    "- Answer only with the requested structure.",
  ].join("\n") + known;
}

export function visionRequestBody(input: { model: string; mediaType: VisionMediaType; base64: string; prompt: string; toolSchema?: object }) {
  return {
    model: input.model,
    max_tokens: 4096,
    tools: [{ name: VISION_TOOL_NAME, description: "Record the results read from the screenshot.", input_schema: input.toolSchema ?? archiveToolSchema }],
    tool_choice: { type: "tool", name: VISION_TOOL_NAME },
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: input.mediaType, data: input.base64 } },
          { type: "text", text: input.prompt },
        ],
      },
    ],
  };
}

function text(value: unknown, max = 160): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** The structured object of a Claude tool answer (null when missing). */
export function claudeToolInput(body: unknown): unknown {
  const content = (body as { content?: unknown })?.content;
  if (!Array.isArray(content)) return null;
  const call = content.find((block) => (block as { type?: unknown })?.type === "tool_use" && (block as { name?: unknown }).name === VISION_TOOL_NAME) as { input?: unknown } | undefined;
  return call?.input ?? null;
}

/** The JSON object of a Gemini answer (null when missing or not JSON). */
export function geminiJson(body: unknown): unknown {
  const parts = (body as { candidates?: { content?: { parts?: { text?: unknown }[] } }[] })?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts) ? parts.map((part) => (typeof part?.text === "string" ? part.text : "")).join("") : "";
  return jsonFromText(text);
}

/**
 * JSON object inside a model's text answer: plain, in a ```json block, or with
 * words around it (models without a JSON mode, e.g. Gemma). Null when there is none.
 */
export function jsonFromText(text: string): unknown {
  if (!text) return null;
  const cleaned = text.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    try {
      return JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      return null;
    }
  }
}

/** For models without a JSON mode: the answer format, appended to the prompt. */
export function jsonOnlyInstruction(schema: object): string {
  return `\n\nAnswer with exactly one JSON object and nothing else (no explanation, no markdown). It must follow this JSON schema:\n${JSON.stringify(schema)}`;
}

/** The JSON object of an OpenAI-style chat answer (Mistral). */
export function chatCompletionJson(body: unknown): unknown {
  const content = (body as { choices?: { message?: { content?: unknown } }[] })?.choices?.[0]?.message?.content;
  if (typeof content === "string") return jsonFromText(content);
  if (Array.isArray(content)) return jsonFromText(content.map((part) => (typeof (part as { text?: unknown })?.text === "string" ? (part as { text: string }).text : "")).join(""));
  return null;
}

/** Reads the Claude tool answer; anything unexpected is dropped instead of trusted. */
export function parseVisionResponse(body: unknown): VisionReading | null {
  return parseVisionInput(claudeToolInput(body));
}

/** Free alternative: Google Gemini (JSON answer in the first text part). */
export function geminiRequestBody(input: {
  mediaType: VisionMediaType; base64: string; prompt: string; responseSchema?: object;
  /** Gemma: no JSON mode, the format is in the prompt */ plainJson?: boolean;
  /** Less or no thinking: much faster for reading tables (see geminiThinkingConfig) */ thinkingConfig?: object;
}) {
  const thinking = input.thinkingConfig ? { thinkingConfig: input.thinkingConfig } : {};
  return {
    contents: [{ role: "user", parts: [{ inline_data: { mime_type: input.mediaType, data: input.base64 } }, { text: input.prompt }] }],
    generationConfig: input.plainJson
      ? { temperature: 0, ...thinking }
      : { temperature: 0, responseMimeType: "application/json", responseSchema: input.responseSchema ?? archiveGeminiSchema, ...thinking },
  };
}

/** Mistral (OpenAI-style chat with an image). */
export function mistralRequestBody(input: { model: string; mediaType: VisionMediaType; base64: string; prompt: string }) {
  return {
    model: input.model,
    temperature: 0,
    max_tokens: 4096,
    response_format: { type: "json_object" },
    messages: [{
      role: "user",
      content: [
        { type: "text", text: input.prompt },
        { type: "image_url", image_url: `data:${input.mediaType};base64,${input.base64}` },
      ],
    }],
  };
}

export const archiveGeminiSchema = {
  type: "OBJECT",
  properties: {
    kind: { type: "STRING", enum: ["race", "sprint", "qualifying", "other"] },
    raceName: { type: "STRING", nullable: true },
    rows: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          position: { type: "STRING" },
          driver: { type: "STRING" },
          team: { type: "STRING", nullable: true },
          fastestLap: { type: "BOOLEAN" },
          points: { type: "NUMBER", nullable: true },
          uncertain: { type: "BOOLEAN" },
        },
        required: ["position", "driver", "fastestLap", "uncertain"],
      },
    },
  },
  required: ["kind", "rows"],
} as const;

export function parseGeminiResponse(body: unknown): VisionReading | null {
  return parseVisionInput(geminiJson(body));
}

/** Checks an archive answer (already unwrapped from the API body). */
export function parseVisionInput(value: unknown): VisionReading | null {
  const input = value as { kind?: unknown; raceName?: unknown; rows?: unknown } | undefined;
  if (!input || !Array.isArray(input.rows)) return null;
  const kind: VisionKind = input.kind === "qualifying" || input.kind === "sprint" || input.kind === "other" ? input.kind : "race";
  const rows = input.rows.slice(0, 40).flatMap((raw) => {
    const row = raw as Record<string, unknown>;
    const driver = text(row.driver);
    if (!driver) return [];
    const points = typeof row.points === "number" && Number.isFinite(row.points) && row.points >= 0 && row.points <= 200 ? String(row.points) : "";
    return [{
      position: text(typeof row.position === "number" ? String(row.position) : row.position, 8),
      driver,
      team: text(row.team),
      fastestLap: row.fastestLap === true,
      points,
      uncertain: row.uncertain === true || !parseArchivePosition(text(typeof row.position === "number" ? String(row.position) : row.position, 8)),
    }];
  });
  return { kind, raceName: text(input.raceName) || null, rows };
}

/**
 * Turns one reading into table rows. A qualifying screen adds no rows:
 * it only marks the pole sitter in the race rows of the same round.
 */
export function mergeVisionReading(
  rows: readonly ArchiveRowDraft[],
  reading: VisionReading,
  target: { season: string; league: string; round: string; race: string },
): { rows: ArchiveRowDraft[]; added: number; note: string } {
  const sameRace = (row: ArchiveRowDraft) => row.season === target.season && row.league === target.league && row.round === target.round;
  if (reading.kind === "other") return { rows: [...rows], added: 0, note: "Kein Ergebnisbildschirm erkannt." };
  if (reading.kind === "qualifying") {
    const poleName = reading.rows.find((row) => parseArchivePosition(row.position)?.position === 1)?.driver;
    if (!poleName) return { rows: [...rows], added: 0, note: "Qualifying erkannt, aber kein P1 gefunden." };
    const key = poleName.toLowerCase();
    let found = false;
    const next = rows.map((row) => {
      if (!sameRace(row)) return row;
      const isPole = row.driver.trim().toLowerCase() === key;
      found ||= isPole;
      return { ...row, pole: isPole };
    });
    return { rows: next, added: 0, note: found ? `Qualifying: Pole für ${poleName} gesetzt.` : `Qualifying: Pole ${poleName} – lade zuerst das Rennergebnis dieser Runde hoch.` };
  }
  if (reading.kind === "sprint") return { rows: [...rows], added: 0, note: "Sprint erkannt – Sprints werden im Archiv nicht gezählt." };

  const raceName = target.race || reading.raceName || "";
  const kept = rows.filter((row) => !sameRace(row));
  // Keep a pole that was already set (e.g. qualifying uploaded first).
  const previousPole = rows.find((row) => sameRace(row) && row.pole)?.driver.trim().toLowerCase();
  const added = reading.rows.map((row) => emptyArchiveRow({
    season: target.season,
    league: target.league,
    round: target.round,
    race: raceName,
    position: row.position,
    driver: row.driver,
    team: row.team,
    fastestLap: row.fastestLap,
    points: row.points,
    pole: previousPole !== undefined && row.driver.trim().toLowerCase() === previousPole,
  }));
  const uncertain = reading.rows.filter((row) => row.uncertain).length;
  return {
    rows: [...kept, ...added],
    added: added.length,
    note: `${added.length} Fahrer gelesen${raceName ? ` (${raceName})` : ""}${uncertain ? ` – ${uncertain} unsicher, bitte prüfen` : ""}.`,
  };
}
