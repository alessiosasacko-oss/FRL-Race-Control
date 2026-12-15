import "server-only";

import { cache } from "react";
import { getPrismaClient } from "@/lib/db/prisma";

export type PrincipalTeam = { id: number; name: string; color: string };

/**
 * Teams the user leads in the current season – as team principal or co-principal.
 * Each of them gets its own channel in the menu, named after the team.
 */
export const getPrincipalTeams = cache(async (userId: number): Promise<PrincipalTeam[]> => {
  const rows = await getPrismaClient()
    .teamOrganization.findMany({
      where: {
        active: true,
        archivedAt: null,
        OR: [
          { seasons: { some: { season: { isCurrent: true }, OR: [{ principalUserId: userId }, { coPrincipalUserId: userId }] } } },
          { teams: { some: { principalUserId: userId, season: { isCurrent: true } } } },
        ],
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true, color: true },
    })
    .catch((): PrincipalTeam[] => []);
  return rows;
});
