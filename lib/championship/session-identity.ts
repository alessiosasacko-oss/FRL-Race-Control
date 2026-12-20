import { screenshotGamertag } from "./screenshot-format";

/**
 * A driver or team change made in one session of a weekend (e.g. qualifying). On saving it is
 * carried over to the other sessions (race, sprint) so the same fix is not needed twice.
 */
export type SessionIdentityChange = {
  /** The row before the change: the chosen driver, or the lobby name of an unregistered one. */
  from: { driverId: number | null; name: string | null };
  to: {
    driverId?: number;
    teamId?: number | null;
    expectedDriverId?: number | null;
    substitute?: boolean;
  };
};

type DraftRow = Record<string, unknown>;

function isRecord(value: unknown): value is DraftRow {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeName(value: unknown): string {
  return typeof value === "string" ? value.trim().toLocaleLowerCase("de") : "";
}

/** Only well-formed changes from the browser are used. */
export function parseIdentityChanges(value: unknown): SessionIdentityChange[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 200).flatMap((entry) => {
    if (!isRecord(entry) || !isRecord(entry.from) || !isRecord(entry.to)) return [];
    const fromDriver = Number(entry.from.driverId);
    const fromName = typeof entry.from.name === "string" ? entry.from.name.trim().slice(0, 64) : "";
    const from = Number.isInteger(fromDriver) && fromDriver > 0 ? { driverId: fromDriver, name: null } : fromName ? { driverId: null, name: fromName } : null;
    if (!from) return [];
    const to: SessionIdentityChange["to"] = {};
    const driverId = Number(entry.to.driverId);
    if (entry.to.driverId !== undefined && entry.to.driverId !== null && Number.isInteger(driverId) && driverId > 0) to.driverId = driverId;
    const teamId = Number(entry.to.teamId);
    if (entry.to.teamId !== undefined && entry.to.teamId !== null && Number.isInteger(teamId) && teamId !== 0) to.teamId = teamId;
    if (to.driverId) {
      const expected = Number(entry.to.expectedDriverId);
      to.expectedDriverId = Number.isInteger(expected) && expected > 0 ? expected : null;
      to.substitute = entry.to.substitute === true;
    }
    return to.driverId || to.teamId ? [{ from, to }] : [];
  });
}

function rowMatches(row: DraftRow, from: SessionIdentityChange["from"]): boolean {
  if (from.driverId) return row.driverId === from.driverId;
  const name = normalizeName(from.name);
  if (!name || typeof row.driverId === "number") return false;
  return normalizeName(row.guestName) === name || normalizeName(screenshotGamertag(typeof row.notes === "string" ? row.notes : null)) === name;
}

/**
 * Applies the changes, in order, to the draft rows of another session. A driver already in
 * another row there is not doubled. Returns null when nothing changed.
 */
export function applyIdentityChanges(rows: readonly unknown[], changes: readonly SessionIdentityChange[]): unknown[] | null {
  let changed = false;
  const next = rows.map((row) => (isRecord(row) ? { ...row } : row));
  for (const change of changes) {
    const index = next.findIndex((row) => isRecord(row) && rowMatches(row, change.from));
    if (index < 0) continue;
    const row = next[index] as DraftRow;
    if (change.to.driverId && change.to.driverId !== row.driverId) {
      const elsewhere = next.some((other, otherIndex) => otherIndex !== index && isRecord(other) && other.driverId === change.to.driverId);
      if (elsewhere) continue;
      row.driverId = change.to.driverId;
      row.guestName = null;
      row.expectedDriverId = change.to.expectedDriverId ?? null;
      row.substitute = change.to.substitute ?? false;
      if (screenshotGamertag(typeof row.notes === "string" ? row.notes : null)) row.notes = null;
      changed = true;
    }
    if (change.to.teamId && change.to.teamId > 0 && row.representedTeamId !== change.to.teamId) {
      row.representedTeamId = change.to.teamId;
      changed = true;
    }
  }
  return changed ? next : null;
}
