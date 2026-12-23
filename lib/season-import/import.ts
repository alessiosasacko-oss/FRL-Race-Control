import "server-only";

import { Prisma, ResultPublicationStatus, ResultSession as PrismaResultSession, ResultStatus as PrismaResultStatus, RaceSession as PrismaRaceSession, RaceStatus } from "@/generated/prisma/client";
import { getPrismaClient } from "@/lib/db/prisma";
import { recalculateChampionship } from "@/lib/championship/recalculation";
import { synchronizeGlobalTeamPrincipalChampionship } from "@/lib/championship/team-principal-championship";
import { createGuestDriver } from "@/lib/championship/guest-drivers";
import { ensureInternalTeamSlot } from "@/lib/master-data/internal-team-slots";
import { displayName, driverKey, teamKey, type RltRow } from "./rlt-reading";

/**
 * Season import from the RLT result graphics: creates the season, its rounds and the
 * published qualifying / sprint / race results – silently (no Discord posts, no notifications).
 */

export type ImportRound = {
  round: number;
  name: string;
  circuit: string | null;
  countryCode: string | null;
  /** ISO date-time of the round in this league */
  date: string;
  mystery?: boolean;
  qualifying?: RltRow[] | null;
  sprint?: RltRow[] | null;
  race?: RltRow[] | null;
};

export type ImportInput = {
  season: { name: string; startsOn: string; endsOn: string };
  leagueCode: string;
  rounds: ImportRound[];
};

export type ImportReport = {
  seasonId: number;
  league: string;
  rounds: number;
  results: number;
  matchedDrivers: string[];
  guestDrivers: string[];
  unknownTeams: string[];
  warnings: string[];
};

function globalKey(name: string, startsOn: string): string {
  const key = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 170);
  return `${key}-${startsOn}`;
}

export async function importSeasonRounds(input: ImportInput, actorId: number): Promise<ImportReport> {
  const prisma = getPrismaClient();
  const league = await prisma.league.findFirst({ where: { code: input.leagueCode }, select: { id: true, code: true } });
  if (!league) throw new Error(`Liga ${input.leagueCode} nicht gefunden.`);
  const mainLeagues = await prisma.league.findMany({ where: { active: true, code: { in: ["F1", "F2", "F3", "F4", "F5", "F6"] } }, orderBy: [{ displayOrder: "asc" }, { id: "asc" }], select: { id: true } });

  // Season (shared by F1–F6), created once, never current.
  let season = await prisma.season.findFirst({ where: { name: input.season.name, participatingLeagues: { some: { id: league.id } } }, select: { id: true } });
  if (!season) {
    season = await prisma.season.create({
      data: {
        leagueId: mainLeagues[0]?.id ?? league.id,
        globalKey: globalKey(input.season.name, input.season.startsOn),
        name: input.season.name,
        startsOn: new Date(`${input.season.startsOn}T00:00:00.000Z`),
        endsOn: new Date(`${input.season.endsOn}T00:00:00.000Z`),
        active: true,
        isCurrent: false,
        participatingLeagues: { connect: mainLeagues },
      },
      select: { id: true },
    });
  }
  const seasonId = season.id;

  const [drivers, organizations, tracks] = await Promise.all([
    prisma.driver.findMany({ select: { id: true, name: true, eaName: true, leagueId: true, userId: true, user: { select: { discordUsername: true, discordGlobalName: true } } } }),
    prisma.teamOrganization.findMany({ where: { archivedAt: null }, select: { id: true, name: true } }),
    prisma.track.findMany({ select: { id: true, name: true, countryCode: true } }),
  ]);
  // Driver lookup: registered drivers first, this league first.
  const byKey = new Map<string, (typeof drivers)[number]>();
  const ordered = [...drivers].sort((a, b) => Number(Boolean(b.userId)) - Number(Boolean(a.userId)) || Number(b.leagueId === league.id) - Number(a.leagueId === league.id));
  for (const driver of ordered) {
    for (const name of [driver.name, driver.eaName, driver.user?.discordGlobalName, driver.user?.discordUsername]) {
      const key = name ? driverKey(name) : "";
      if (key && !byKey.has(key)) byKey.set(key, driver);
    }
  }
  const orgByKey = new Map<string, number>();
  for (const organization of organizations) {
    const key = teamKey(organization.name);
    if (key && !orgByKey.has(key)) orgByKey.set(key, organization.id);
  }

  const report: ImportReport = { seasonId, league: league.code, rounds: 0, results: 0, matchedDrivers: [], guestDrivers: [], unknownTeams: [], warnings: [] };
  const matched = new Set<string>();
  const guests = new Set<string>();
  const guestIds = new Map<string, number>();
  const slotIds = new Map<number, number>();

  const driverIdFor = async (printed: string): Promise<number> => {
    const name = displayName(printed);
    const key = driverKey(name);
    const found = byKey.get(key);
    if (found) {
      matched.add(`${name} → ${found.name}`);
      return found.id;
    }
    const known = guestIds.get(key);
    if (known) return known;
    const id = await createGuestDriver(name, league.id);
    guestIds.set(key, id);
    byKey.set(key, { id, name, eaName: name, leagueId: league.id, userId: null, user: null });
    guests.add(name);
    return id;
  };
  const teamIdFor = async (printed: string, fallback: number | null): Promise<number | null> => {
    const key = teamKey(printed);
    const organizationId = key ? orgByKey.get(key) : undefined;
    if (!organizationId) {
      if (printed) report.unknownTeams.push(printed);
      return fallback;
    }
    const cached = slotIds.get(organizationId);
    if (cached) return cached;
    const slot = await ensureInternalTeamSlot(prisma, { organizationId, seasonId, leagueId: league.id });
    slotIds.set(organizationId, slot.id);
    return slot.id;
  };

  const importedRaceIds: number[] = [];
  for (const round of [...input.rounds].sort((a, b) => a.round - b.round)) {
    const date = new Date(round.date);
    if (Number.isNaN(date.getTime())) throw new Error(`Runde ${round.round}: ungültiges Datum.`);
    const track = tracks.find((item) => item.countryCode === round.countryCode && round.circuit && item.name.toLowerCase().includes(round.circuit.toLowerCase().split(" ")[0]))
      ?? tracks.find((item) => item.countryCode === round.countryCode) ?? null;
    let race = await prisma.race.findUnique({ where: { seasonId_round: { seasonId, round: round.round } }, select: { id: true, sprint: true } });
    const sprint = Boolean(round.sprint?.length);
    if (!race) {
      race = await prisma.race.create({
        data: {
          seasonId,
          trackId: track?.id ?? null,
          name: round.name,
          circuit: round.circuit,
          countryCode: round.countryCode,
          round: round.round,
          weekendDate: new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())),
          scheduledAt: date,
          timezone: "Europe/Berlin",
          status: round.race?.length ? RaceStatus.COMPLETED : RaceStatus.SCHEDULED,
          sessions: [PrismaRaceSession.PRACTICE, PrismaRaceSession.QUALIFYING, ...(sprint ? [PrismaRaceSession.SPRINT] : []), PrismaRaceSession.RACE],
          sprint,
          mystery: Boolean(round.mystery),
        },
        select: { id: true, sprint: true },
      });
    } else if (sprint && !race.sprint) {
      await prisma.race.update({ where: { id: race.id }, data: { sprint: true } });
    }
    await prisma.raceLeagueSchedule.upsert({
      where: { raceId_leagueId: { raceId: race.id, leagueId: league.id } },
      update: { scheduledAt: date },
      create: { raceId: race.id, leagueId: league.id, scheduledAt: date, timezone: "Europe/Berlin" },
    });
    report.rounds += 1;
    importedRaceIds.push(race.id);

    const qualifyingGrid = new Map<string, number>();
    for (const row of round.qualifying ?? []) qualifyingGrid.set(driverKey(displayName(row.driver)), row.position);
    const sessions: Array<[PrismaResultSession, RltRow[] | null | undefined]> = [
      [PrismaResultSession.QUALIFYING, round.qualifying],
      [PrismaResultSession.SPRINT, round.sprint],
      [PrismaResultSession.RACE, round.race],
    ];
    for (const [session, rows] of sessions) {
      if (!rows?.length) continue;
      const isQualifying = session === PrismaResultSession.QUALIFYING;
      const winner = rows.find((row) => row.position === 1);
      const fastest = isQualifying ? null : rows.filter((row) => row.bestLapMs).sort((a, b) => (a.bestLapMs ?? 0) - (b.bestLapMs ?? 0))[0] ?? null;
      const prepared: Prisma.RaceResultCreateManyInput[] = [];
      const usedDrivers = new Set<number>();
      let firstTeam: number | null = null;
      for (const row of [...rows].sort((a, b) => a.position - b.position)) {
        const driverId = await driverIdFor(row.driver);
        if (usedDrivers.has(driverId)) {
          report.warnings.push(`Runde ${round.round} ${session}: ${row.driver} doppelt – übersprungen.`);
          continue;
        }
        usedDrivers.add(driverId);
        const teamId = await teamIdFor(row.team, firstTeam);
        if (!teamId) {
          report.warnings.push(`Runde ${round.round} ${session}: ${row.driver} ohne Team – übersprungen.`);
          continue;
        }
        firstTeam ??= teamId;
        const finished = row.status === "FINISHED";
        const gap = row.position === 1 ? 0 : row.gapMs;
        const total = isQualifying ? null : row.position === 1 ? row.timeMs : row.timeMs ?? (winner?.timeMs && gap !== null ? winner.timeMs + gap : null);
        const grid = isQualifying ? null : row.grid ?? (session === PrismaResultSession.RACE ? qualifyingGrid.get(driverKey(displayName(row.driver))) ?? null : null);
        prepared.push({
          resultSessionId: 0,
          driverId,
          representedTeamId: teamId,
          position: row.position,
          finalPosition: row.position,
          startingPosition: grid,
          baseStatus: row.status as PrismaResultStatus,
          status: row.status as PrismaResultStatus,
          gapToWinnerMs: finished && !row.lapsBehind ? (isQualifying ? (row.timeMs && winner?.timeMs ? row.timeMs - winner.timeMs : gap) : gap) : null,
          lapsBehind: row.lapsBehind,
          totalTimeMs: finished ? total : null,
          adjustedTimeMs: finished ? total : null,
          fastestLapMs: isQualifying ? null : row.bestLapMs,
          fastestLap: Boolean(fastest && fastest === row),
          qualifyingTimeMs: isQualifying ? row.timeMs ?? row.bestLapMs : null,
          polePosition: isQualifying && row.position === 1,
          lapsCompleted: row.laps ?? 0,
          penaltySeconds: row.penaltySeconds,
          effectivePenaltyMs: row.penaltySeconds * 1000,
        });
      }
      const existing = await prisma.raceResultSession.findUnique({ where: { raceId_leagueId_session: { raceId: race.id, leagueId: league.id, session } }, select: { id: true } });
      await prisma.$transaction(async (transaction) => {
        let sessionId = existing?.id;
        if (sessionId) {
          await transaction.raceResult.deleteMany({ where: { resultSessionId: sessionId } });
          await transaction.raceResultSession.update({ where: { id: sessionId }, data: { publicationStatus: ResultPublicationStatus.PUBLISHED, publishedAt: date, lockedAt: date, draftPayload: Prisma.DbNull, publishedByUserId: actorId } });
        } else {
          sessionId = (await transaction.raceResultSession.create({
            data: { raceId: race.id, leagueId: league.id, session, publicationStatus: ResultPublicationStatus.PUBLISHED, publishedAt: date, lockedAt: date, publishedByUserId: actorId },
            select: { id: true },
          })).id;
        }
        await transaction.raceResult.createMany({ data: prepared.map((row) => ({ ...row, resultSessionId: sessionId })) });
      });
      report.results += prepared.length;
    }
  }

  await prisma.$transaction(async (transaction) => {
    await recalculateChampionship(transaction, league.id, seasonId, actorId, { discordDelivery: false });
  }, { timeout: 60_000 });
  // Gesamt-Team-WM (TCWM): count the imported weekends, without notifications.
  for (const raceId of importedRaceIds) {
    await prisma.$transaction(
      (transaction) => synchronizeGlobalTeamPrincipalChampionship(transaction, raceId, actorId, { notify: false }),
      { timeout: 60_000 },
    );
  }
  report.matchedDrivers = [...matched].sort();
  report.guestDrivers = [...guests].sort();
  report.unknownTeams = [...new Set(report.unknownTeams)];
  return report;
}

/** Removes a season with everything in it (races, results, standings, teams, finances). */
export async function deleteSeasonCompletely(seasonId: number, confirmName: string): Promise<{ name: string; races: number }> {
  const prisma = getPrismaClient();
  const season = await prisma.season.findUnique({ where: { id: seasonId }, select: { id: true, name: true, isCurrent: true, _count: { select: { races: true } } } });
  if (!season) throw new Error("Saison nicht gefunden.");
  if (season.name !== confirmName) throw new Error("Der Name zur Bestätigung stimmt nicht.");
  if (season.isCurrent) throw new Error("Die aktuelle Saison kann nicht gelöscht werden.");
  const race = { race: { seasonId } };
  await prisma.$transaction(async (t) => {
    await t.teamFinanceTransaction.deleteMany({ where: { OR: [{ seasonId }, race] } });
    await t.raceFinanceSettlement.deleteMany({ where: { OR: [{ seasonId }, race] } });
    await t.seasonFinanceSettlement.deleteMany({ where: { seasonId } });
    await t.sponsorContract.deleteMany({ where: { seasonId } });
    await t.financeRuleSet.deleteMany({ where: { seasonId } });
    await t.fiaTicket.deleteMany({ where: { OR: [{ seasonId }, race] } });
    await t.championshipAdjustment.deleteMany({ where: { OR: [{ seasonId }, race] } });
    await t.championshipAudit.deleteMany({ where: { OR: [{ seasonId }, race] } });
    await t.resultGraphic.deleteMany({ where: race });
    await t.raceResult.deleteMany({ where: { resultSession: race } });
    await t.raceResultSession.deleteMany({ where: race });
    await t.raceAttendance.deleteMany({ where: race });
    await t.attendanceAudit.deleteMany({ where: race });
    await t.race.deleteMany({ where: { seasonId } });
    const championships = await t.championship.findMany({ where: { seasonId }, select: { id: true } });
    const championshipIds = championships.map((item) => item.id);
    await t.driverStanding.deleteMany({ where: { championshipId: { in: championshipIds } } });
    await t.teamStanding.deleteMany({ where: { OR: [{ championshipId: { in: championshipIds } }, { team: { seasonId } }] } });
    await t.championship.deleteMany({ where: { seasonId } });
    await t.scoringConfiguration.deleteMany({ where: { seasonId } });
    await t.driverSeasonAssignment.deleteMany({ where: { seasonId } });
    await t.teamOrganizationSeason.deleteMany({ where: { seasonId } });
    await t.team.deleteMany({ where: { seasonId } });
    await t.season.delete({ where: { id: seasonId } });
    // Team accounts are global: recount balance and totals from the bookings that are left.
    await t.$executeRaw`
      UPDATE "TeamFinanceAccount" AS a SET
        "balanceEuro" = COALESCE(s.balance, 0),
        "totalIncomeEuro" = COALESCE(s.income, 0),
        "totalExpensesEuro" = COALESCE(s.expenses, 0),
        "ledgerRevision" = a."ledgerRevision" + 1
      FROM "TeamFinanceAccount" AS b
      LEFT JOIN (
        SELECT "accountId",
          SUM("amountEuro") AS balance,
          SUM(CASE WHEN "amountEuro" > 0 THEN "amountEuro" ELSE 0 END) AS income,
          SUM(CASE WHEN "amountEuro" < 0 THEN -"amountEuro" ELSE 0 END) AS expenses
        FROM "TeamFinanceTransaction" GROUP BY "accountId"
      ) AS s ON s."accountId" = b.id
      WHERE a.id = b.id`;
  }, { timeout: 60_000 });
  return { name: season.name, races: season._count.races };
}
