/**
 * Accent colors for the league switcher (F1 … F6). A color stored on the
 * league always wins; otherwise the series number in the league code picks a
 * fixed broadcast color, so F1 always looks like F1 across the whole app.
 */
const seriesColors: Record<number, string> = {
  1: "#E10600",
  2: "#1E88E5",
  3: "#00A19B",
  4: "#F59E0B",
  5: "#A855F7",
  6: "#EC4899",
};

const fallbackColors = ["#E10600", "#1E88E5", "#00A19B", "#F59E0B", "#A855F7", "#EC4899"];

const hexColor = /^#[0-9a-f]{6}$/i;

export function leagueAccentColor(
  league: { code: string; color?: string | null },
  index = 0,
): string {
  if (league.color && hexColor.test(league.color)) return league.color;
  const series = /F\s*(\d)/i.exec(league.code)?.[1];
  if (series && seriesColors[Number(series)]) return seriesColors[Number(series)];
  return fallbackColors[index % fallbackColors.length];
}

/** Short broadcast label for a league code, e.g. "FRL-F1" → "F1". */
export function leagueShortLabel(code: string): string {
  const series = /F\s*(\d+)/i.exec(code);
  return series ? `F${series[1]}` : code;
}
