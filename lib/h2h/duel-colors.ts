/**
 * Colours of the two sides of a Head-to-Head: each driver's team colour.
 * Without a team the left side is FRL blue, the right side light grey. Two
 * drivers of the same team (or nearly the same colour) would melt into one,
 * so the right side then becomes a lighter (or darker) shade of it.
 */

const FALLBACK_A = "#1460FF";
const FALLBACK_B = "#D9DEE7";

function hex(value: string | null | undefined): string | null {
  const text = value?.trim() ?? "";
  if (/^#[0-9a-f]{6}$/i.test(text)) return text.toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(text)) return `#${[...text.slice(1)].map((digit) => digit + digit).join("")}`.toUpperCase();
  return null;
}

function rgb(value: string): [number, number, number] {
  return [1, 3, 5].map((index) => parseInt(value.slice(index, index + 2), 16)) as [number, number, number];
}

/** Rough distance of two colours (0 = same, ~441 = black vs. white). */
export function colorDistance(left: string, right: string): number {
  const [r1, g1, b1] = rgb(left);
  const [r2, g2, b2] = rgb(right);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

/** Mixes a colour with white (share 0 … 1 of white). */
export function lighten(value: string, share: number): string {
  return `#${rgb(value)
    .map((channel) => Math.round(channel + (255 - channel) * share).toString(16).padStart(2, "0"))
    .join("")}`.toUpperCase();
}

/** Mixes a colour with black (share 0 … 1 of black). */
export function darken(value: string, share: number): string {
  return `#${rgb(value)
    .map((channel) => Math.round(channel * (1 - share)).toString(16).padStart(2, "0"))
    .join("")}`.toUpperCase();
}

export function duelColors(teamA: string | null | undefined, teamB: string | null | undefined): { a: string; b: string } {
  const a = hex(teamA) ?? FALLBACK_A;
  let b = hex(teamB) ?? FALLBACK_B;
  if (colorDistance(a, b) < 60) {
    b = [lighten(b, 0.55), darken(b, 0.5), FALLBACK_B, FALLBACK_A].find((candidate) => colorDistance(a, candidate) >= 60) ?? FALLBACK_A;
  }
  return { a, b };
}
