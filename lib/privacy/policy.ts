/**
 * Current version of the privacy policy. Bump it whenever the policy text
 * changes materially – everyone is then shown it again once to take note.
 */
export const PRIVACY_VERSION = "2026-12-11";
export const PRIVACY_UPDATED_LABEL = "11. Dezember 2026";

/** Cookie that remembers an accepted version, so the layout can skip the DB check. */
export const PRIVACY_COOKIE = "frl-privacy";

export function privacyCookieValue(userId: number): string {
  return `${userId}-${PRIVACY_VERSION}`;
}

export function isCurrentPrivacyVersion(version: string | null | undefined): boolean {
  return version === PRIVACY_VERSION;
}
