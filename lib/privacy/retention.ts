/** Change logs (who changed results, penalties, finances …) are kept this long (privacy policy, section 9). */
export const AUDIT_RETENTION_YEARS = 2;

/** Everything created before this moment is past the retention period. */
export function auditRetentionCutoff(now: Date = new Date()): Date {
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - AUDIT_RETENTION_YEARS);
  return cutoff;
}
