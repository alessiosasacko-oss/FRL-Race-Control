import type { RemakeRace } from "./races";

/** Next race still to come (or running), else null. */
export function nextRemakeRace(races: readonly RemakeRace[], now = Date.now()): RemakeRace | null {
  return (
    races
      .filter((race) => race.status !== "CANCELLED" && race.status !== "COMPLETED" && new Date(race.scheduledAt).getTime() > now - 4 * 60 * 60 * 1000)
      .sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt))[0] ?? null
  );
}
