import type { AppDesign } from "./app-design";

/**
 * What the league publishes for everyone: the standard design, whether it is
 * fixed for all members, and an optional special design (Christmas …) for a
 * time span. Pure – no database access.
 */

export const APP_SPECIALS = ["NONE", "WEIHNACHTEN", "SILVESTER", "OSTERN", "HALLOWEEN", "SOMMER"] as const;
export type AppSpecial = (typeof APP_SPECIALS)[number];

export type AppLook = {
  defaultDesign: AppDesign;
  lockDesign: boolean;
  special: AppSpecial;
  specialFrom: Date | null;
  specialUntil: Date | null;
};

export const DEFAULT_APP_LOOK: AppLook = { defaultDesign: "klassisch", lockDesign: false, special: "NONE", specialFrom: null, specialUntil: null };

export const appSpecialInfo: Record<Exclude<AppSpecial, "NONE">, { label: string; text: string; preview: string; primary: string; secondary: string; hero: string }> = {
  WEIHNACHTEN: {
    label: "Weihnachten",
    text: "Rot, Tannengrün und Gold, dazu leiser Schneefall.",
    preview: "radial-gradient(60% 60% at 75% 70%,#f5c542 0%,transparent 70%),linear-gradient(160deg,#7a0d16,#b3121f 45%,#0f4d2e 100%)",
    primary: "#C8102E",
    secondary: "#F5C542",
    hero: "radial-gradient(70% 45% at 75% 62%, rgb(245 197 66 / 0.55) 0%, transparent 75%), linear-gradient(180deg, #5c0a12 0%, #a3101c 32%, #6d0c15 60%, #0c3a24 100%)",
  },
  SILVESTER: {
    label: "Silvester",
    text: "Schwarz und Gold mit funkelnden Lichtern.",
    preview: "radial-gradient(50% 50% at 70% 40%,#ffd86b 0%,transparent 65%),linear-gradient(160deg,#1a1405,#3d2e08 50%,#0b0b0c 100%)",
    primary: "#D4A017",
    secondary: "#FFE08A",
    hero: "radial-gradient(70% 45% at 75% 55%, rgb(255 216 107 / 0.55) 0%, transparent 75%), linear-gradient(180deg, #2a2006 0%, #5a440c 35%, #2a2006 65%, #0b0b0c 100%)",
  },
  OSTERN: {
    label: "Ostern",
    text: "Frisches Grün und Pastell.",
    preview: "radial-gradient(60% 60% at 75% 70%,#ffe48a 0%,transparent 70%),linear-gradient(160deg,#1f6b4a,#4fb38a 50%,#b58ad8 100%)",
    primary: "#2E9E6B",
    secondary: "#F7D774",
    hero: "radial-gradient(70% 45% at 75% 62%, rgb(255 228 138 / 0.5) 0%, transparent 75%), linear-gradient(180deg, #11402c 0%, #23805a 35%, #5d4a86 70%, #0b0b0c 100%)",
  },
  HALLOWEEN: {
    label: "Halloween",
    text: "Kürbis-Orange auf tiefem Lila.",
    preview: "radial-gradient(60% 60% at 75% 70%,#ff8a1f 0%,transparent 70%),linear-gradient(160deg,#1c0a2e,#4b1c6e 50%,#0b0b0c 100%)",
    primary: "#F26B1D",
    secondary: "#9B5DE5",
    hero: "radial-gradient(70% 45% at 75% 62%, rgb(255 138 31 / 0.6) 0%, transparent 75%), linear-gradient(180deg, #1c0a2e 0%, #4b1c6e 35%, #2a0f40 65%, #0b0b0c 100%)",
  },
  SOMMER: {
    label: "Sommer",
    text: "Sonnengelb und Türkis.",
    preview: "radial-gradient(60% 60% at 75% 70%,#ffd23f 0%,transparent 70%),linear-gradient(160deg,#006d77,#00a6a6 50%,#ff9f1c 100%)",
    primary: "#00A6A6",
    secondary: "#FFD23F",
    hero: "radial-gradient(70% 45% at 75% 62%, rgb(255 210 63 / 0.6) 0%, transparent 75%), linear-gradient(180deg, #00454c 0%, #008b8b 35%, #005f66 65%, #0b0b0c 100%)",
  },
};

export function parseAppSpecial(value: unknown): AppSpecial {
  return APP_SPECIALS.includes(value as AppSpecial) ? (value as AppSpecial) : "NONE";
}

/** The special design that is on right now (inside its optional time span), or null. */
export function activeSpecial(look: AppLook, now = new Date()): Exclude<AppSpecial, "NONE"> | null {
  if (look.special === "NONE") return null;
  if (look.specialFrom && now < look.specialFrom) return null;
  if (look.specialUntil && now >= look.specialUntil) return null;
  return look.special;
}

/** Own choice (cookie) wins unless the league fixed the design for everyone; without a choice the published standard applies. */
export function resolveAppDesign(cookie: string | null | undefined, look: AppLook): AppDesign {
  if (look.lockDesign || !cookie) return look.defaultDesign;
  return cookie === "remake" || cookie === "neu" ? "remake" : "klassisch";
}

const BERLIN = "Europe/Berlin";

function berlinOffsetMs(at: Date): number {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: BERLIN, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(at).map((part) => [part.type, part.value]));
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  return asUtc - at.getTime();
}

/** "2026-12-01T18:00" from a datetime-local field, read as German time. Empty → null. */
export function berlinLocalToDate(value: string | null | undefined): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec((value ?? "").trim());
  if (!match) return null;
  const guess = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5])));
  const first = new Date(guess.getTime() - berlinOffsetMs(guess));
  return new Date(guess.getTime() - berlinOffsetMs(first));
}

/** A date as "YYYY-MM-DDTHH:mm" in German time, for a datetime-local field. */
export function dateToBerlinLocal(date: Date | null): string {
  if (!date) return "";
  const shifted = new Date(date.getTime() + berlinOffsetMs(date));
  return shifted.toISOString().slice(0, 16);
}
