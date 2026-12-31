/**
 * "Paddock colours": everything that belongs to a team is painted in the
 * team colour, podium places in gold, silver and bronze. Small helpers so
 * every list, card and poster uses the same strengths.
 */

export const NEUTRAL_TEAM = "#4B5563";

/** A valid #RRGGBB team colour, else the fallback (grey for drivers without a team). */
export function paintColor(value: string | null | undefined, fallback = NEUTRAL_TEAM): string {
  return value && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

/** Row background: the team colour fades out from the left edge. */
export function teamWash(color: string, strength = 26): string {
  const soft = Math.max(4, Math.round(strength / 4));
  return `linear-gradient(90deg, color-mix(in srgb, ${color} ${strength}%, transparent) 0%, color-mix(in srgb, ${color} ${soft}%, transparent) 50%, transparent 85%)`;
}

/** Card background: a glow in the team colour from one corner. */
export function teamGlow(color: string, corner: "top-right" | "bottom-right" | "top-left" = "top-right", strength = 50): string {
  const at = corner === "top-right" ? "100% 0%" : corner === "bottom-right" ? "100% 100%" : "0% 0%";
  return `radial-gradient(120% 110% at ${at}, color-mix(in srgb, ${color} ${strength}%, transparent) 0%, color-mix(in srgb, ${color} ${Math.round(strength / 3)}%, transparent) 45%, transparent 78%)`;
}

const PODIUM = ["#FFB020", "#C9D1DB", "#D08A4E"] as const;

/** Gold, silver, bronze for places 1–3, else null. */
export function podiumColor(position: number | null | undefined): string | null {
  return position && position >= 1 && position <= 3 ? PODIUM[position - 1] : null;
}
