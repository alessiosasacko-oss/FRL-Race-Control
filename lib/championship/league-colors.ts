/**
 * Official FRL league colors (F1 … F6). The series number in the league code
 * picks the color, so F1 always looks like F1 across the app and in every
 * graphic. Leagues outside F1–F6 use their stored color, then a fallback.
 */
export const FRL_SERIES_COLORS: Record<number, string> = {
  1: "#00DDFF",
  2: "#FF9C00",
  3: "#0FFF00",
  4: "#FFCC00",
  5: "#FF2222",
  6: "#FF00FF",
};

const fallbackColors = ["#00DDFF", "#FF9C00", "#0FFF00", "#FFCC00", "#FF2222", "#FF00FF"];

const hexColor = /^#[0-9a-f]{6}$/i;

export function leagueAccentColor(
  league: { code: string; color?: string | null },
  index = 0,
): string {
  const series = /F\s*(\d)/i.exec(league.code)?.[1];
  if (series && FRL_SERIES_COLORS[Number(series)]) return FRL_SERIES_COLORS[Number(series)];
  if (league.color && hexColor.test(league.color)) return league.color;
  return fallbackColors[index % fallbackColors.length];
}

/** Short broadcast label for a league code, e.g. "FRL-F1" → "F1". */
export function leagueShortLabel(code: string): string {
  const series = /F\s*(\d+)/i.exec(code);
  return series ? `F${series[1]}` : code;
}
