/** Grid penalties staff can hand out in qualifying (places back on the race grid). */
export const GRID_PENALTY_OPTIONS = [3, 5, 10, 15, 20] as const;
export const MAX_GRID_PENALTY = 30;

export type GridEntry = { driverId: number; position: number; gridPenalty?: number | null };

/**
 * Race grid from the qualifying order and grid penalties: a driver with a penalty
 * drops that many places behind the unpenalised drivers (at most to the back);
 * everyone else moves up. Penalised drivers on the same spot keep their qualifying order.
 */
export function applyGridPenalties(entries: readonly GridEntry[]): Map<number, number> {
  const penalty = (entry: GridEntry) => Math.max(0, Math.min(MAX_GRID_PENALTY, Math.round(entry.gridPenalty ?? 0)));
  const keyed = [...entries]
    .sort((a, b) => a.position - b.position)
    .map((entry, index) => ({ entry, key: index + penalty(entry), penalised: penalty(entry) > 0 }));
  keyed.sort((a, b) => a.key - b.key || Number(a.penalised) - Number(b.penalised) || a.entry.position - b.entry.position);
  return new Map(keyed.map(({ entry }, index) => [entry.driverId, index + 1]));
}
