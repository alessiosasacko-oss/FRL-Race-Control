import "server-only";

import { revalidateTag, updateTag } from "next/cache";

/** Cache tag of the statistics entries (archive + published results). */
export const STATS_CACHE_TAG = "stats-entries";

/**
 * After results or the archive changed: the statistics are rebuilt on the next visit.
 * updateTag works only inside server actions (fresh data right away); elsewhere the
 * entry is marked stale and refreshed in the background.
 */
export function refreshStatsCache(): void {
  try {
    updateTag(STATS_CACHE_TAG);
  } catch {
    revalidateTag(STATS_CACHE_TAG, "max");
  }
}
