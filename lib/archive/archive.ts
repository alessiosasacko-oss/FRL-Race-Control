import "server-only";

import { getPrismaClient } from "@/lib/db/prisma";
import { archiveDriverKey, archiveDriverKeyWithoutTags, type ArchiveRace } from "./rows";

const CREATE_CHUNK = 1000;

/**
 * Normalised app driver names and EA / in-game names → driver id
 * (only names that belong to exactly one driver). Names with league / role tags
 * ("Alessio Losacco F2") also count without the tag; an exact name always wins.
 */
async function appDriverIdsByKey(): Promise<Map<string, number>> {
  const drivers = await getPrismaClient().driver.findMany({ select: { id: true, name: true, eaName: true } });
  const exact = new Map<string, number | null>();
  const withoutTags = new Map<string, number | null>();
  const add = (map: Map<string, number | null>, key: string, id: number) => map.set(key, map.has(key) && map.get(key) !== id ? null : id);
  for (const driver of drivers) {
    for (const name of [driver.name, driver.eaName]) {
      if (!name?.trim()) continue;
      add(exact, archiveDriverKey(name), driver.id);
      const stripped = archiveDriverKeyWithoutTags(name);
      if (stripped) add(withoutTags, stripped, driver.id);
    }
  }
  const byKey = new Map(withoutTags);
  for (const [key, id] of exact) byKey.set(key, id);
  return new Map([...byKey].filter((entry): entry is [string, number] => entry[1] !== null));
}

/**
 * Archive names without an app driver are kept as "temporary" drivers (name only).
 * As soon as someone with that name or EA name has a driver profile (e.g. after
 * signing up), their old results are linked here, the nation entered in the archive
 * is copied to the profile, and the caller recalculates their career numbers.
 */
export async function claimArchiveResults(): Promise<{ driverIds: number[]; names: number }> {
  const prisma = getPrismaClient();
  const open = await prisma.archiveResult.findMany({ where: { driverId: null }, distinct: ["driverKey"], select: { driverKey: true } });
  if (!open.length) return { driverIds: [], names: 0 };
  const appDrivers = await appDriverIdsByKey();
  const claims: [string, number][] = [];
  for (const row of open as { driverKey: string }[]) {
    const driverId = appDrivers.get(row.driverKey);
    if (driverId !== undefined) claims.push([row.driverKey, driverId]);
  }
  if (!claims.length) return { driverIds: [], names: 0 };
  const countries = await countriesByKey(claims.map(([key]) => key));
  for (const [driverKey, driverId] of claims) {
    await prisma.archiveResult.updateMany({ where: { driverKey, driverId: null }, data: { driverId } });
    const countryCode = countries.get(driverKey);
    if (countryCode) await prisma.driver.update({ where: { id: driverId }, data: { countryCode, flag: countryCode } });
  }
  return { driverIds: [...new Set(claims.map(([, driverId]) => driverId))], names: claims.length };
}

/** Nations already set for former drivers stay set when their next season is imported. */
async function countriesByKey(keys: readonly string[]): Promise<Map<string, string>> {
  if (!keys.length) return new Map();
  const rows = await getPrismaClient().archiveResult.findMany({
    where: { driverKey: { in: [...keys] }, countryCode: { not: null } },
    distinct: ["driverKey"],
    select: { driverKey: true, countryCode: true },
  });
  return new Map(rows.map((row) => [row.driverKey, row.countryCode as string]));
}

/** Names that were already linked by hand keep their link in every later import. */
async function linkedDriverIdsByKey(keys: readonly string[]): Promise<Map<string, number>> {
  if (!keys.length) return new Map();
  const rows = await getPrismaClient().archiveResult.findMany({
    where: { driverKey: { in: [...keys] }, driverId: { not: null } },
    distinct: ["driverKey"],
    select: { driverKey: true, driverId: true },
  });
  return new Map(rows.map((row) => [row.driverKey, row.driverId as number]));
}

/**
 * Saves the races. A race that already exists (same season, league, round) is replaced
 * completely, so importing the same screenshot twice never doubles anything.
 * Returns every app driver whose career numbers have to be recalculated.
 */
/**
 * Saves archive races (same season, league and round are replaced).
 * `countryOverrides`: nation per driver key from the source (e.g. Racing League Tools).
 */
export async function importArchiveRaces(races: readonly ArchiveRace[], countryOverrides: ReadonlyMap<string, string> = new Map()) {
  const prisma = getPrismaClient();
  const keys = [...new Set(races.flatMap((race) => race.results.map((result) => result.driverKey)))];
  const [linked, appDrivers, countries] = await Promise.all([linkedDriverIdsByKey(keys), appDriverIdsByKey(), countriesByKey(keys)]);
  const driverIdFor = (key: string) => linked.get(key) ?? appDrivers.get(key) ?? null;

  const outcome = await prisma.$transaction(async (tx) => {
    const seasonIds = new Map<string, number>();
    for (const race of races) {
      const seasonKey = `${race.season}\u0000${race.league}`;
      if (seasonIds.has(seasonKey)) continue;
      const season = await tx.archiveSeason.upsert({
        where: { name_leagueCode: { name: race.season, leagueCode: race.league } },
        create: { name: race.season, leagueCode: race.league, sortOrder: race.seasonOrder },
        update: { sortOrder: race.seasonOrder },
        select: { id: true },
      });
      seasonIds.set(seasonKey, season.id);
    }

    const raceIds: number[] = [];
    const rows: {
      raceId: number; position: number | null; status: string; driverName: string; driverKey: string; driverId: number | null;
      teamName: string | null; countryCode: string | null; pole: boolean; fastestLap: boolean; points: number;
    }[] = [];
    for (const race of races) {
      const seasonId = seasonIds.get(`${race.season}\u0000${race.league}`)!;
      const raceDate = race.date ? new Date(`${race.date}T00:00:00.000Z`) : null;
      const saved = await tx.archiveRace.upsert({
        where: { seasonId_round: { seasonId, round: race.round } },
        create: { seasonId, round: race.round, name: race.race, raceDate },
        // Keep a known date when a later import has none.
        update: raceDate ? { name: race.race, raceDate } : { name: race.race },
        select: { id: true },
      });
      raceIds.push(saved.id);
      for (const result of race.results) {
        rows.push({
          raceId: saved.id,
          position: result.position,
          status: result.status,
          driverName: result.driverName,
          driverKey: result.driverKey,
          driverId: driverIdFor(result.driverKey),
          teamName: result.team,
          countryCode: countryOverrides.get(result.driverKey) ?? countries.get(result.driverKey) ?? null,
          pole: result.pole,
          fastestLap: result.fastestLap,
          points: result.points,
        });
      }
    }

    // Season period = first and last race day.
    for (const seasonId of new Set(seasonIds.values())) {
      const span = await tx.archiveRace.aggregate({ where: { seasonId }, _min: { raceDate: true }, _max: { raceDate: true } });
      await tx.archiveSeason.update({ where: { id: seasonId }, data: { startsOn: span._min.raceDate, endsOn: span._max.raceDate } });
    }

    const previous = await tx.archiveResult.findMany({
      where: { raceId: { in: raceIds }, driverId: { not: null } },
      select: { driverId: true },
    });
    const replaced = await tx.archiveResult.deleteMany({ where: { raceId: { in: raceIds } } });
    for (let index = 0; index < rows.length; index += CREATE_CHUNK) {
      await tx.archiveResult.createMany({ data: rows.slice(index, index + CREATE_CHUNK) });
    }
    return {
      races: raceIds.length,
      results: rows.length,
      replacedResults: replaced.count,
      affectedDriverIds: [...new Set([...previous.map((row) => row.driverId as number), ...rows.flatMap((row) => (row.driverId ? [row.driverId] : []))])],
      unlinkedNames: new Set(rows.filter((row) => row.driverId === null).map((row) => row.driverKey)).size,
    };
  }, { timeout: 120_000, maxWait: 15_000 });

  // The source knows the nation (e.g. Racing League Tools): app drivers get it on their profile too.
  const nations = new Map<number, string>();
  for (const [key, countryCode] of countryOverrides) {
    const driverId = driverIdFor(key);
    if (driverId) nations.set(driverId, countryCode);
  }
  for (const [id, countryCode] of nations) {
    await prisma.driver.update({ where: { id }, data: { countryCode, flag: countryCode } });
  }

  return outcome;
}

export type ArchiveRaceRow = {
  position: number | null; status: string; driverName: string; driverKey: string;
  team: string | null; pole: boolean; fastestLap: boolean; points: number;
};

/**
 * Replaces the results of one archived race (edited in the season archive). Season, league and
 * round stay as they are; names keep their driver link and nation like in an import.
 */
export async function replaceArchiveRaceResults(raceId: number, rows: readonly ArchiveRaceRow[]) {
  const prisma = getPrismaClient();
  const keys = [...new Set(rows.map((row) => row.driverKey))];
  const [linked, appDrivers, countries] = await Promise.all([linkedDriverIdsByKey(keys), appDriverIdsByKey(), countriesByKey(keys)]);
  const driverIdFor = (key: string) => linked.get(key) ?? appDrivers.get(key) ?? null;
  return prisma.$transaction(async (tx) => {
    const previous = await tx.archiveResult.findMany({ where: { raceId, driverId: { not: null } }, select: { driverId: true } });
    await tx.archiveResult.deleteMany({ where: { raceId } });
    const data = rows.map((row) => ({
      raceId, position: row.position, status: row.status, driverName: row.driverName, driverKey: row.driverKey,
      driverId: driverIdFor(row.driverKey), teamName: row.team, countryCode: countries.get(row.driverKey) ?? null,
      pole: row.pole, fastestLap: row.fastestLap, points: row.points,
    }));
    if (data.length) await tx.archiveResult.createMany({ data });
    return {
      results: data.length,
      affectedDriverIds: [...new Set([...previous.map((row) => row.driverId as number), ...data.flatMap((row) => (row.driverId ? [row.driverId] : []))])],
    };
  }, { timeout: 30_000, maxWait: 10_000 });
}

/** Links every archived result of one name to an app driver (or removes the link) and sets its nation. */
export async function linkArchiveDriver(driverKey: string, driverId: number | null, countryCode: string | null = null) {
  const prisma = getPrismaClient();
  const previous = await prisma.archiveResult.findMany({
    where: { driverKey, driverId: { not: null } },
    distinct: ["driverId"],
    select: { driverId: true },
  });
  const updated = await prisma.archiveResult.updateMany({ where: { driverKey }, data: { driverId, countryCode } });
  return {
    updated: updated.count,
    affectedDriverIds: [...new Set([...previous.map((row) => row.driverId as number), ...(driverId ? [driverId] : [])])],
  };
}

export async function deleteArchiveSeason(seasonId: number) {
  const prisma = getPrismaClient();
  const linked = await prisma.archiveResult.findMany({
    where: { race: { seasonId }, driverId: { not: null } },
    distinct: ["driverId"],
    select: { driverId: true },
  });
  await prisma.archiveSeason.delete({ where: { id: seasonId } });
  return { affectedDriverIds: linked.map((row) => row.driverId as number) };
}

export type ArchiveOverview = Awaited<ReturnType<typeof getArchiveOverview>>;

export async function getArchiveOverview() {
  const prisma = getPrismaClient();
  const [seasons, names, drivers, users] = await Promise.all([
    prisma.archiveSeason.findMany({
      orderBy: [{ sortOrder: "desc" }, { leagueCode: "asc" }],
      select: {
        id: true,
        name: true,
        leagueCode: true,
        startsOn: true,
        endsOn: true,
        races: { orderBy: { round: "asc" }, select: { id: true, round: true, name: true, raceDate: true, _count: { select: { results: true } } } },
      },
    }),
    prisma.archiveResult.groupBy({
      by: ["driverKey", "driverId"],
      _count: { _all: true },
      _max: { driverName: true, countryCode: true },
    }),
    prisma.driver.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, active: true } }),
    // Registered without a driver profile (no league): may still have raced in the past.
    prisma.user.findMany({ where: { driver: { is: null } }, orderBy: { displayName: "asc" }, select: { id: true, displayName: true } }),
  ]);

  const driverNames = new Map(drivers.map((driver) => [driver.id, driver.name]));
  const people = new Map<string, { driverKey: string; name: string; results: number; driverId: number | null; countryCode: string | null }>();
  for (const row of names) {
    const existing = people.get(row.driverKey);
    const results = (existing?.results ?? 0) + row._count._all;
    people.set(row.driverKey, {
      driverKey: row.driverKey,
      name: row._max.driverName ?? row.driverKey,
      results,
      driverId: existing?.driverId ?? row.driverId,
      countryCode: existing?.countryCode ?? row._max.countryCode ?? null,
    });
  }

  return {
    seasons: seasons.map((season) => ({
      id: season.id,
      name: season.name,
      leagueCode: season.leagueCode,
      startsOn: season.startsOn?.toISOString().slice(0, 10) ?? null,
      endsOn: season.endsOn?.toISOString().slice(0, 10) ?? null,
      races: season.races.map((race) => ({ id: race.id, round: race.round, name: race.name, date: race.raceDate?.toISOString().slice(0, 10) ?? null, results: race._count.results })),
    })),
    names: [...people.values()]
      .map((person) => ({ ...person, linkedName: person.driverId ? driverNames.get(person.driverId) ?? null : null }))
      .sort((a, b) => Number(a.driverId !== null) - Number(b.driverId !== null) || b.results - a.results || a.name.localeCompare(b.name, "de")),
    drivers: drivers.map((driver) => ({ id: driver.id, name: driver.name, active: driver.active })),
    users: users.map((user) => ({ id: user.id, name: user.displayName })),
  };
}

/**
 * Archive link for a registered user without a driver profile (no league): creates a former-driver
 * profile (no league, not active) so the old results show up in their profile. Existing profile is reused.
 */
export async function ensureArchiveDriverForUser(userId: number, countryCode: string | null): Promise<number> {
  const prisma = getPrismaClient();
  const existing = await prisma.driver.findUnique({ where: { userId }, select: { id: true } });
  if (existing) return existing.id;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { displayName: true } });
  if (!user) throw new Error("USER_NOT_FOUND");
  const country = countryCode ?? "DE";
  try {
    const driver = await prisma.driver.create({
      data: { userId, name: user.displayName.slice(0, 160), number: 0, countryCode: country, flag: country, leagueId: null, active: false },
      select: { id: true },
    });
    return driver.id;
  } catch (error: unknown) {
    const again = await prisma.driver.findUnique({ where: { userId }, select: { id: true } });
    if (again) return again.id;
    throw error;
  }
}

/** Names the image recognition should prefer (app drivers + everyone already in the archive). */
export async function knownDriverNames(limit = 400): Promise<string[]> {
  const prisma = getPrismaClient();
  const [drivers, archived] = await Promise.all([
    prisma.driver.findMany({ select: { name: true, eaName: true } }),
    prisma.archiveResult.findMany({ distinct: ["driverKey"], select: { driverName: true }, take: limit }),
  ]);
  const appNames = drivers.flatMap((driver) => [driver.eaName, driver.name]).filter((name): name is string => Boolean(name?.trim()));
  return [...new Set([...appNames, ...archived.map((row) => row.driverName)])].slice(0, limit);
}
