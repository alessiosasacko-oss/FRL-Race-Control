import "server-only";
import { getPrismaClient } from "@/lib/db/prisma";

export type RemakeStandingRow = {
  position: number;
  points: number;
  wins: number;
  driver: { id: number; name: string; number: number; imageUrl: string | null; teamName: string | null; teamColor: string | null };
};

/** Top of a league's driver standings with pictures (for the start page). */
export async function getRemakeTopDrivers(seasonId: number, leagueId: number, take = 3): Promise<RemakeStandingRow[]> {
  const rows = await getPrismaClient().driverStanding.findMany({
    where: { championship: { seasonId, leagueId } },
    orderBy: { position: "asc" },
    take,
    select: {
      position: true, points: true, wins: true,
      driver: { select: { id: true, name: true, number: true, imageUrl: true, team: { select: { name: true, color: true, organization: { select: { name: true, color: true } } } } } },
    },
  });
  return rows.map((row) => {
    const team = row.driver.team?.organization ?? row.driver.team ?? null;
    return {
      position: row.position,
      points: row.points,
      wins: row.wins,
      driver: { id: row.driver.id, name: row.driver.name, number: row.driver.number, imageUrl: row.driver.imageUrl, teamName: team?.name ?? null, teamColor: team?.color ?? null },
    };
  });
}
