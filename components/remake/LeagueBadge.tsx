import { leagueAccentColor, leagueShortLabel } from "@/lib/championship/league-colors";

/** Black or white text, whichever reads better on the league colour. */
function textOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.25 ? "#0B0B0C" : "#FFFFFF";
}

/** F1 … F6 as a small box in the official league colour. */
export default function LeagueBadge({ code, color, className = "" }: { code: string; color?: string | null; className?: string }) {
  const background = leagueAccentColor({ code, color });
  return (
    <span className={`inline-flex h-7 min-w-9 shrink-0 items-center justify-center rounded-md px-2 text-xs font-black tracking-tight ${className}`} style={{ background, color: textOn(background) }}>
      {leagueShortLabel(code)}
    </span>
  );
}

/** Pill style for league switches: filled in the league colour when active, outlined otherwise. */
export function leagueChipStyle(code: string, active: boolean, color?: string | null): React.CSSProperties {
  const accent = leagueAccentColor({ code, color });
  // Inactive: league colour as text; the light mode darkens it via --chip-text (globals.css) so yellow stays readable.
  return active
    ? { background: accent, borderColor: accent, color: textOn(accent) }
    : ({ borderColor: `${accent}66`, "--chip": accent, color: "var(--chip-text, var(--chip))" } as React.CSSProperties);
}
