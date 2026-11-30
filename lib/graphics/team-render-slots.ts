export type TeamRenderImages = { id: number; driverOneGraphicImageUrl: string | null; driverTwoGraphicImageUrl: string | null };
export type TeamSeat = { organizationId: number; slot: 1 | 2 };

/** Graphic seat of one driver in the season/league of the graphic (DriverSeasonAssignment). */
export type SeasonSeatAssignment = { driverId: number; organizationId: number | null; graphicSlot: number | null };

/** What a published result row knows about the seat it was driven in. */
export type ResultSeatSource = {
  driverId: number;
  substitute: boolean;
  expectedDriverId: number | null;
  /** Organization of the season team the row was scored for (RaceResult.representedTeam). */
  representedOrganizationId: number | null;
  /** Snapshot captured by the database when the result was published. */
  graphicSlot: number | null;
  graphicOrganizationId: number | null;
};

const isSlot = (value: number | null | undefined): value is 1 | 2 => value === 1 || value === 2;

/** Only persisted result snapshots may choose team artwork, never the current Driver.teamId. */
export function resultTeamRenderImage(
  snapshot: { graphicSlot: number | null; graphicOrganizationId: number | null } | undefined,
  organizations: readonly TeamRenderImages[],
): string | null {
  if (!snapshot || !isSlot(snapshot.graphicSlot) || snapshot.graphicOrganizationId === null) return null;
  return teamSeatImage({ organizationId: snapshot.graphicOrganizationId, slot: snapshot.graphicSlot }, organizations);
}

export function teamSeatImage(seat: TeamSeat | null, organizations: readonly TeamRenderImages[]): string | null {
  if (!seat) return null;
  const team = organizations.find((value) => value.id === seat.organizationId);
  return (seat.slot === 1 ? team?.driverOneGraphicImageUrl : team?.driverTwoGraphicImageUrl) ?? null;
}

/**
 * Seat (team + driver slot) a result row was driven in.
 *
 * 1. The snapshot captured at publication always wins: it preserves history after
 *    later transfers or slot swaps.
 * 2. Without a snapshot (results published before the slot was configured) the
 *    season assignment of the same season/league is used, but ONLY when it belongs
 *    to the very team the result was scored for. A driver who has since moved to
 *    another team therefore never receives the new team's artwork on old results.
 * Substitutes take the seat of the regular driver they replaced, never their own.
 */
export function resolveResultSeat(row: ResultSeatSource, seasonSeats: readonly SeasonSeatAssignment[]): TeamSeat | null {
  if (isSlot(row.graphicSlot) && row.graphicOrganizationId !== null) return { organizationId: row.graphicOrganizationId, slot: row.graphicSlot };
  const seatDriverId = row.substitute ? row.expectedDriverId : row.driverId;
  if (seatDriverId === null || row.representedOrganizationId === null) return null;
  const seat = seasonSeats.find((candidate) => candidate.driverId === seatDriverId);
  if (!seat || !isSlot(seat.graphicSlot) || seat.organizationId !== row.representedOrganizationId) return null;
  return { organizationId: seat.organizationId, slot: seat.graphicSlot };
}

/** Seat of a driver in the season/league of a standings graphic. */
export function seasonDriverSeat(driverId: number, seasonSeats: readonly SeasonSeatAssignment[]): TeamSeat | null {
  const seat = seasonSeats.find((candidate) => candidate.driverId === driverId);
  return seat && seat.organizationId !== null && isSlot(seat.graphicSlot) ? { organizationId: seat.organizationId, slot: seat.graphicSlot } : null;
}

/** Both seat images of a team, in slot order, skipping empty slots. */
export function teamSeatImages(organizationId: number | null | undefined, organizations: readonly TeamRenderImages[]): string[] {
  const team = organizations.find((value) => value.id === organizationId);
  return team ? [team.driverOneGraphicImageUrl, team.driverTwoGraphicImageUrl].filter((url): url is string => Boolean(url)) : [];
}
