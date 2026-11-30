import {
  longSetupFieldKeys,
  setupConditions,
  setupFieldKeys,
  setupSessionTypes,
  type SetupCondition,
  type SetupSessionType,
} from "./setup-fields";

export const MAX_SETUP_IMAGES = 8;
export const MAX_SETUP_VIDEOS = 8;

export type SetupVideoLink = { label: string; url: string };

export type TeamSetupInput = {
  trackId: number;
  title: string;
  sessionType: SetupSessionType;
  conditions: SetupCondition;
  values: Record<string, string>;
  notes: string | null;
  imagePaths: string[];
  videoLinks: SetupVideoLink[];
};

export type SetupInputResult =
  | { ok: true; data: TeamSetupInput }
  | { ok: false; errors: Record<string, string[]> };

type FormLike = {
  get(name: string): unknown;
  getAll(name: string): unknown[];
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Storage path of a screenshot owned by exactly this team. */
export function isTeamSetupImagePath(path: string, organizationId: number): boolean {
  return new RegExp(
    `^team-setups/${organizationId}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.webp$`,
  ).test(path);
}

export function normalizeVideoUrl(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * Parses the setup form. A setup is valid with fixed values, notes,
 * screenshots or videos – any combination, but not completely empty.
 */
export function parseTeamSetupForm(
  form: FormLike,
  organizationId: number,
): SetupInputResult {
  const errors: Record<string, string[]> = {};
  const add = (field: string, message: string) => {
    (errors[field] ??= []).push(message);
  };

  const trackId = Number(text(form.get("trackId")));
  if (!Number.isInteger(trackId) || trackId <= 0) add("trackId", "Bitte eine Strecke wählen.");

  const title = text(form.get("title"));
  if (title.length < 2) add("title", "Bitte einen Titel mit mindestens 2 Zeichen angeben.");
  if (title.length > 120) add("title", "Der Titel darf höchstens 120 Zeichen lang sein.");

  const sessionType = text(form.get("sessionType")) || "RACE";
  if (!setupSessionTypes.includes(sessionType as SetupSessionType)) {
    add("sessionType", "Ungültige Session.");
  }
  const conditions = text(form.get("conditions")) || "DRY";
  if (!setupConditions.includes(conditions as SetupCondition)) {
    add("conditions", "Ungültige Bedingungen.");
  }

  const values: Record<string, string> = {};
  for (const key of setupFieldKeys) {
    const value = text(form.get(`value.${key}`));
    if (!value) continue;
    const limit = longSetupFieldKeys.has(key) ? 500 : 40;
    if (value.length > limit) {
      add(`value.${key}`, `Höchstens ${limit} Zeichen.`);
      continue;
    }
    values[key] = value;
  }

  const notes = text(form.get("notes"));
  if (notes.length > 10_000) add("notes", "Die Notizen dürfen höchstens 10.000 Zeichen lang sein.");

  let imagePaths: string[] = [];
  const rawImages = text(form.get("imagePaths"));
  if (rawImages) {
    try {
      const parsed: unknown = JSON.parse(rawImages);
      imagePaths = Array.isArray(parsed)
        ? [...new Set(parsed.filter((item): item is string => typeof item === "string"))]
        : [];
    } catch {
      add("imagePaths", "Die Screenshot-Liste ist ungültig.");
    }
  }
  if (imagePaths.some((path) => !isTeamSetupImagePath(path, organizationId))) {
    add("imagePaths", "Ein Screenshot gehört nicht zu diesem Team.");
  }
  if (imagePaths.length > MAX_SETUP_IMAGES) {
    add("imagePaths", `Höchstens ${MAX_SETUP_IMAGES} Screenshots.`);
  }

  const labels = form.getAll("videoLabel").map(text);
  const urls = form.getAll("videoUrl").map(text);
  const videoLinks: SetupVideoLink[] = [];
  urls.forEach((rawUrl, index) => {
    const label = labels[index] ?? "";
    if (!rawUrl && !label) return;
    const url = normalizeVideoUrl(rawUrl);
    if (!url) {
      add("videoLinks", `Video ${index + 1}: Bitte einen gültigen https-Link angeben.`);
      return;
    }
    if (label.length > 60) {
      add("videoLinks", `Video ${index + 1}: Bezeichnung höchstens 60 Zeichen.`);
      return;
    }
    videoLinks.push({ label: label || "Video", url });
  });
  if (videoLinks.length > MAX_SETUP_VIDEOS) {
    add("videoLinks", `Höchstens ${MAX_SETUP_VIDEOS} Videos.`);
  }

  if (
    Object.keys(values).length === 0 &&
    !notes &&
    imagePaths.length === 0 &&
    videoLinks.length === 0
  ) {
    add("content", "Trage Setup-Werte, Notizen, Screenshots oder ein Video ein.");
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    data: {
      trackId,
      title,
      sessionType: sessionType as SetupSessionType,
      conditions: conditions as SetupCondition,
      values,
      notes: notes || null,
      imagePaths,
      videoLinks,
    },
  };
}

/** Reads stored JSON defensively (old or hand-edited rows never break a page). */
export function storedSetupValues(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(
      (entry): entry is [string, string] =>
        setupFieldKeys.has(entry[0]) && typeof entry[1] === "string",
    ),
  );
}

export function storedVideoLinks(value: unknown): SetupVideoLink[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const { label, url } = item as Record<string, unknown>;
    const safeUrl = typeof url === "string" ? normalizeVideoUrl(url) : null;
    return safeUrl
      ? [{ label: typeof label === "string" && label ? label : "Video", url: safeUrl }]
      : [];
  });
}
