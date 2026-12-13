// Shared (client + server): defaults and validation for the maintenance page content.

export type MaintenanceSettings = {
  enabled: boolean;
  title: string;
  message: string;
  backgroundUrl: string | null;
  startedAt: string | null;
  /** During maintenance everyone else may open their own profile and the settings (instead of the update page). */
  profilePreview: boolean;
};

/** Cookie: staff look at the app exactly like a driver does in the profile preview. */
export const PREVIEW_TEST_COOKIE = "frl-vorschau-test";

/** Request header set by proxy.ts with the requested path (read by the protected layout). */
export const PATHNAME_HEADER = "x-frl-pathname";

/** Pages a driver may open while maintenance runs with the profile preview switched on. */
export const PROFILE_PREVIEW_PATHS = ["/profile", "/settings"] as const;

export function isProfilePreviewPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return PROFILE_PREVIEW_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export const MAINTENANCE_DEFAULTS = {
  title: "Race Control wird aktualisiert",
  message: "Wir bauen gerade etwas Neues für euch. Gleich ist alles wieder da – die Seite lädt dann von selbst neu.",
} as const;

export const MAINTENANCE_LIMITS = { title: 120, message: 1000 } as const;

/** Only https images may be used as background (no javascript:, data: or http URLs). */
export function safeBackgroundUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && url.toString().length <= 2000 ? url.toString() : null;
  } catch {
    return null;
  }
}

export function cleanMaintenanceText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\r\n/g, "\n").trim().slice(0, max);
  return text === "" ? null : text;
}
