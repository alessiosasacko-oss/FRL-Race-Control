// Pure helpers for driver market values (entered in millions, stored in euro).

const MILLION = BigInt(1_000_000);
const MAX_EURO = BigInt(10_000) * MILLION; // 10 Mrd. – a safe upper bound against typos

/** "9,5" / "9.5" / "12" (millions) → euro. "" → null. Returns "invalid" for anything else. */
export function parseMillions(input: string | null | undefined): bigint | null | "invalid" {
  const raw = (input ?? "").trim().replace(/\s|€|mio\.?/gi, "").replace(",", ".");
  if (raw === "") return null;
  if (!/^\d{1,5}(\.\d{1,3})?$/.test(raw)) return "invalid";
  const [whole, fraction = ""] = raw.split(".");
  const euro = BigInt(whole) * MILLION + BigInt(fraction.padEnd(6, "0").slice(0, 6));
  return euro > MAX_EURO ? "invalid" : euro;
}

/** euro → "9,5" for input fields (no trailing zeros). */
export function toMillionsInput(euro: bigint | string | null | undefined): string {
  if (euro === null || euro === undefined || euro === "") return "";
  const value = BigInt(euro);
  const whole = value / MILLION;
  const fraction = (value % MILLION).toString().padStart(6, "0").replace(/0+$/, "");
  return fraction ? `${whole},${fraction}` : `${whole}`;
}

/** euro → "9,5 Mio. €" */
export function formatMarketValue(euro: bigint | string | null | undefined): string {
  if (euro === null || euro === undefined || euro === "") return "–";
  return `${toMillionsInput(euro)} Mio. €`;
}

export function formatMarketRange(minEuro: bigint | string | null | undefined, maxEuro: bigint | string | null | undefined): string {
  const hasMin = minEuro !== null && minEuro !== undefined && minEuro !== "";
  const hasMax = maxEuro !== null && maxEuro !== undefined && maxEuro !== "";
  if (hasMin && hasMax) return `${toMillionsInput(minEuro)}–${toMillionsInput(maxEuro)} Mio. €`;
  if (hasMin) return `ab ${toMillionsInput(minEuro)} Mio. €`;
  if (hasMax) return `bis ${toMillionsInput(maxEuro)} Mio. €`;
  return "keine Spanne";
}

export function isWithinRange(value: bigint, minEuro: bigint | null, maxEuro: bigint | null): boolean {
  return (minEuro === null || value >= minEuro) && (maxEuro === null || value <= maxEuro);
}

export type MarketValueInput = { driverId: number; name: string; value: string };

export type MarketValueCheck =
  | { ok: true; minEuro: bigint | null; maxEuro: bigint | null; values: Array<{ driverId: number; valueEuro: bigint | null }> }
  | { ok: false; message: string };

/** Validates the range and every driver value of one league form. */
export function checkLeagueMarketValues(minInput: string, maxInput: string, drivers: readonly MarketValueInput[]): MarketValueCheck {
  const minEuro = parseMillions(minInput);
  const maxEuro = parseMillions(maxInput);
  if (minEuro === "invalid" || maxEuro === "invalid") return { ok: false, message: "Die Spanne ist ungültig – bitte Millionen eingeben, z. B. 8 oder 9,5." };
  if (minEuro !== null && maxEuro !== null && minEuro > maxEuro) return { ok: false, message: "Der Mindestwert ist größer als der Höchstwert." };
  const invalid: string[] = [];
  const outside: string[] = [];
  const values: Array<{ driverId: number; valueEuro: bigint | null }> = [];
  for (const driver of drivers) {
    const valueEuro = parseMillions(driver.value);
    if (valueEuro === "invalid") {
      invalid.push(driver.name);
      continue;
    }
    if (valueEuro !== null && !isWithinRange(valueEuro, minEuro, maxEuro)) outside.push(driver.name);
    values.push({ driverId: driver.driverId, valueEuro });
  }
  const list = (names: string[]) => names.slice(0, 5).join(", ") + (names.length > 5 ? ` und ${names.length - 5} weitere` : "");
  if (invalid.length > 0) return { ok: false, message: `Ungültiger Marktwert bei ${list(invalid)}.` };
  if (outside.length > 0) return { ok: false, message: `Außerhalb der Spanne (${formatMarketRange(minEuro, maxEuro)}): ${list(outside)}.` };
  return { ok: true, minEuro, maxEuro, values };
}
