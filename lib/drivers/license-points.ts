/**
 * Penalty points ("Strafpunkte") of a driver, summed per season.
 *  - 6 points  → qualifying ban
 *  - 10 points → race ban
 * Two points before each limit the driver and the team principal are warned.
 */
export const QUALIFYING_BAN_POINTS = 6;
export const RACE_BAN_POINTS = 10;
export const LICENSE_WARNING_MARGIN = 2;
export const MAX_POINTS_PER_RESULT = 20;

export type LicenseStatus =
  | "CLEAR"
  | "WARNING_QUALIFYING"
  | "QUALIFYING_BAN"
  | "WARNING_RACE"
  | "RACE_BAN";

export type LicenseThreshold = 4 | 6 | 8 | 10;

export const licenseThresholds: readonly LicenseThreshold[] = [
  (QUALIFYING_BAN_POINTS - LICENSE_WARNING_MARGIN) as LicenseThreshold,
  QUALIFYING_BAN_POINTS as LicenseThreshold,
  (RACE_BAN_POINTS - LICENSE_WARNING_MARGIN) as LicenseThreshold,
  RACE_BAN_POINTS as LicenseThreshold,
];

export function licenseStatus(points: number): LicenseStatus {
  if (points >= RACE_BAN_POINTS) return "RACE_BAN";
  if (points >= RACE_BAN_POINTS - LICENSE_WARNING_MARGIN) return "WARNING_RACE";
  if (points >= QUALIFYING_BAN_POINTS) return "QUALIFYING_BAN";
  if (points >= QUALIFYING_BAN_POINTS - LICENSE_WARNING_MARGIN) return "WARNING_QUALIFYING";
  return "CLEAR";
}

export const licenseStatusLabels: Record<LicenseStatus, string> = {
  CLEAR: "Keine Sperre",
  WARNING_QUALIFYING: "Knapp vor Quali-Sperre",
  QUALIFYING_BAN: "Quali-Sperre",
  WARNING_RACE: "Quali-Sperre · knapp vor Rennsperre",
  RACE_BAN: "Rennsperre",
};

/** Tailwind tone for badges and the points bar. */
export const licenseStatusTone: Record<LicenseStatus, "green" | "yellow" | "orange" | "red"> = {
  CLEAR: "green",
  WARNING_QUALIFYING: "yellow",
  QUALIFYING_BAN: "orange",
  WARNING_RACE: "orange",
  RACE_BAN: "red",
};

/** Most severe threshold reached by going from `before` to `after` points (or null). */
export function crossedLicenseThreshold(
  before: number,
  after: number,
): LicenseThreshold | null {
  let crossed: LicenseThreshold | null = null;
  for (const threshold of licenseThresholds) {
    if (before < threshold && after >= threshold) crossed = threshold;
  }
  return crossed;
}

export function licenseNotificationText(input: {
  threshold: LicenseThreshold;
  points: number;
  driverName: string;
  audience: "DRIVER" | "PRINCIPAL";
}): { title: string; message: string; severe: boolean } {
  const { threshold, points, driverName, audience } = input;
  const subject = audience === "DRIVER" ? "Du hast" : `${driverName} hat`;
  const pronoun = audience === "DRIVER" ? "dich" : driverName;
  switch (threshold) {
    case RACE_BAN_POINTS:
      return {
        title: audience === "DRIVER" ? "Rennsperre: 10 Strafpunkte erreicht" : `Rennsperre für ${driverName}`,
        message: `${subject} ${points} Strafpunkte in dieser Saison gesammelt. Damit gilt eine Rennsperre für das nächste Rennen.`,
        severe: true,
      };
    case QUALIFYING_BAN_POINTS:
      return {
        title: audience === "DRIVER" ? "Quali-Sperre: 6 Strafpunkte erreicht" : `Quali-Sperre für ${driverName}`,
        message: `${subject} ${points} Strafpunkte in dieser Saison gesammelt. Damit gilt eine Qualifying-Sperre. Ab ${RACE_BAN_POINTS} Punkten folgt eine Rennsperre.`,
        severe: true,
      };
    case RACE_BAN_POINTS - LICENSE_WARNING_MARGIN:
      return {
        title: audience === "DRIVER" ? "Achtung: Es wird knapp" : `Achtung: ${driverName} kurz vor Rennsperre`,
        message: `${subject} ${points} Strafpunkte. Bei ${RACE_BAN_POINTS} Punkten gibt es eine Rennsperre – noch ${RACE_BAN_POINTS - points} Punkt(e) bis dahin für ${pronoun}.`,
        severe: false,
      };
    default:
      return {
        title: audience === "DRIVER" ? "Achtung: Es wird knapp" : `Achtung: ${driverName} kurz vor Quali-Sperre`,
        message: `${subject} ${points} Strafpunkte. Bei ${QUALIFYING_BAN_POINTS} Punkten gibt es eine Qualifying-Sperre – noch ${QUALIFYING_BAN_POINTS - points} Punkt(e) bis dahin für ${pronoun}.`,
        severe: false,
      };
  }
}
