/** Driver names compared loosely: case, accents, league suffixes ("F2") and punctuation don't count. */
export function normalizeDriverName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(f[1-6]|cotc|ef)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function levenshtein(left: string, right: string): number {
  if (left === right) return 0;
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= right.length; j += 1) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[right.length];
}

/** 0 (nothing alike) … 1 (same name once normalized). */
export function driverNameSimilarity(left: string, right: string): number {
  const a = normalizeDriverName(left);
  const b = normalizeDriverName(right);
  if (!a || !b) return 0;
  return 1 - levenshtein(a, b) / Math.max(a.length, b.length);
}

/** Likely the same person typed twice (e.g. "Finn Sinnclair" / "Finn Sinclair F2"). */
export function looksLikeSameDriver(left: string, right: string): boolean {
  return driverNameSimilarity(left, right) >= 0.85;
}
