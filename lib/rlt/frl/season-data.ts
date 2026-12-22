/**
 * FRL season → RLT `Standings` (drivers' and constructors' championship) and
 * qualifying session data. Pure: the caller loads results and images.
 */
import type { DriverStandingView, RaceResultsView, ResultRowView, ResultSessionView, TeamStandingView } from "@/lib/championship/types";
import { displayDriverName } from "@/lib/archive/rows";
import { displayNameParts, pointsValue, teamSecondaryColour, teamTextColour, rltCircuit, rltTeamUniqueId, rltTiming, type FrlRltAssets } from "./race-session";

export type SeasonRow = {
  driverId: number; teamId: number; position: number | null; status: string; startingPosition: number | null;
  fastestLap: boolean; polePosition: boolean; points: number; lapsCompleted: number; penaltyMs: number; licensePoints: number;
};
export type SeasonEvent = {
  raceId: number; round: number; name: string; circuit: string | null; countryCode: string | null; scheduledAt: string;
  race: SeasonRow[] | null; sprint: SeasonRow[] | null; qualifying: SeasonRow[] | null;
};

const ALPHA3: Record<string, string> = {
  BH: "BHR", SA: "KSA", AU: "AUS", JP: "JPN", CN: "CHN", US: "USA", IT: "ITA", MC: "MON", CA: "CAN", ES: "ESP", AT: "AUT",
  GB: "GBR", HU: "HUN", BE: "BEL", NL: "NED", AZ: "AZE", SG: "SGP", MX: "MEX", BR: "BRA", QA: "QAT", AE: "UAE", FR: "FRA",
  PT: "POR", DE: "GER", TR: "TUR", RU: "RUS", VN: "VIE",
};

/** Gaps are printed by the theme with its own sign; the leader has none. */
function gapValue(points: number | null) {
  const value = pointsValue(points ?? 0);
  return points === null ? { ...value, StringValue: "", ZeroEmptyStringValue: "" } : { ...value, StringValue: value.StringValue };
}

const finished = (row: SeasonRow) => row.status === "FINISHED";
const classifiedText = (row: SeasonRow | undefined) => !row ? "" : row.status === "DSQ" ? "DSQ" : row.status === "DNS" ? "DNS" : finished(row) && row.position ? String(row.position) : "DNF";
const average = (values: number[]) => values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length * 10) / 10 : 0;

function eventObject(event: SeasonEvent, assets: Pick<FrlRltAssets, "flag">, winnerName: (driverId: number) => string) {
  const track = rltCircuit(event.countryCode, event.circuit, event.name);
  const code = (event.countryCode ?? "").toUpperCase();
  const winner = event.race?.find((row) => row.position === 1 && finished(row));
  return {
    Name: event.name, Round: event.round, Date: event.scheduledAt, DateLocal: event.scheduledAt,
    Track: { Name: track.circuit, CircuitName: track.circuit, CountryName: track.country, Nation: { Code: ALPHA3[code] ?? code, LogotypePath: assets.flag(code) } },
    IsCompleted: Boolean(event.race?.length),
    WinnerString: winner ? winnerName(winner.driverId) : "",
  };
}

function rankWithout(lastPoints: Map<number, number>, totals: Map<number, number>) {
  const previous = [...totals].map(([id, points]) => ({ id, points: points - (lastPoints.get(id) ?? 0) }));
  previous.sort((a, b) => b.points - a.points);
  return new Map(previous.map((entry, index) => [entry.id, index + 1]));
}

export type StandingsInput = {
  drivers: DriverStandingView[];
  teams: TeamStandingView[];
  events: SeasonEvent[];
  year: number;
  assets: FrlRltAssets;
};

/** `Standings` for DriverStandings and TeamStandings layouts. */
export function frlStandingsData(input: StandingsInput) {
  const { assets } = input;
  const events = [...input.events].sort((a, b) => a.round - b.round);
  const completed = events.filter((event) => event.race?.length);
  const nameOf = new Map(input.drivers.map((standing) => [standing.driver.id, displayDriverName(standing.driver.name)]));
  const eventObjects = events.map((event) => eventObject(event, assets, (id) => nameOf.get(id) ?? ""));
  const last = completed[completed.length - 1] ?? null;
  const lastEvent = last ? eventObjects[events.indexOf(last)] : null;
  const pointsIn = (event: SeasonEvent | null, id: number, key: "driverId" | "teamId") => {
    if (!event) return 0;
    return [...(event.race ?? []), ...(event.sprint ?? [])].filter((row) => row[key] === id).reduce((sum, row) => sum + row.points, 0);
  };

  const driverTotals = new Map(input.drivers.map((standing) => [standing.driver.id, standing.points]));
  const previousDrivers = rankWithout(new Map(input.drivers.map((standing) => [standing.driver.id, pointsIn(last, standing.driver.id, "driverId")])), driverTotals);
  const leaderPoints = input.drivers[0]?.points ?? 0;
  const seats = new Map<number, number>();

  const Drivers = input.drivers.map((standing, index) => {
    const id = standing.driver.id;
    const races = completed.map((event) => event.race!.find((row) => row.driverId === id)).filter((row): row is SeasonRow => Boolean(row));
    const quals = events.map((event) => event.qualifying?.find((row) => row.driverId === id)).filter((row): row is SeasonRow => Boolean(row));
    const racePositions = races.filter((row) => finished(row) && row.position).map((row) => row.position!);
    const qualPositions = quals.filter((row) => row.position).map((row) => row.position!);
    const count = (limit: number) => racePositions.filter((position) => position <= limit).length;
    const team = standing.driver.team;
    const seat = team ? (seats.get(team.id) ?? 0) + 1 : 0;
    if (team) seats.set(team.id, seat);
    const name = displayDriverName(standing.driver.name);
    const [part1, part2] = displayNameParts(name);
    const above = input.drivers[index - 1];
    const roundsLeading = completed.filter((_, round) => {
      const totals = new Map<number, number>();
      for (const event of completed.slice(0, round + 1)) for (const row of [...(event.race ?? []), ...(event.sprint ?? [])]) totals.set(row.driverId, (totals.get(row.driverId) ?? 0) + row.points);
      const best = Math.max(0, ...totals.values());
      return best > 0 && totals.get(id) === best;
    }).length;
    return {
      Index: index,
      Position: standing.position,
      Points: pointsValue(standing.points),
      PointsToLeaderDiff: gapValue(index ? leaderPoints - standing.points : null),
      PointsToAboveDiff: gapValue(above ? above.points - standing.points : null),
      PositionJump: (previousDrivers.get(id) ?? standing.position) - standing.position,
      PointsGained: pointsValue(pointsIn(last, id, "driverId")),
      SeatPosition: seat,
      Driver: {
        Name: name, DisplayName: name, DisplayNamePart1: part1, DisplayNamePart2: part2, IsDisplayNameMultiPart: Boolean(part1),
        RaceNumber: standing.driver.number ? String(standing.driver.number) : "", LogotypePath: assets.driverImage(id),
        Nationality: { Code: standing.driver.flag, LogotypePath: assets.flag(standing.driver.flag) },
      },
      Team: team ? {
        Name: team.name, Color: team.color, SecondaryColor: teamSecondaryColour(team.color, team.name), TertiaryColor: teamTextColour(team.color), UniqueId: rltTeamUniqueId(team.name),
        LogotypePath: assets.teamLogo(team.id), DarkLogotypePath: assets.teamDarkLogo?.(team.id) ?? assets.teamLogo(team.id), LightLogotypePath: assets.teamLightLogo?.(team.id) ?? assets.teamLogo(team.id),
      } : { Name: "", Color: "", UniqueId: "" },
      CountP1: count(1), CountP2: racePositions.filter((position) => position === 2).length, CountP3: racePositions.filter((position) => position === 3).length,
      CountTop5: count(5), CountTop10: count(10),
      RaceFastestLapCount: races.filter((row) => row.fastestLap).length,
      RaceDriverDayCount: 0,
      QualDetails: { PoleCount: quals.filter((row) => row.position === 1 || row.polePosition).length },
      PositionsDetails: {
        BestMajorRacePosition: racePositions.length ? Math.min(...racePositions) : "",
        WorstMajorRacePosition: racePositions.length ? Math.max(...racePositions) : "",
        AverageMajorRacePosition: average(racePositions),
        BestMajorQualPosition: qualPositions.length ? Math.min(...qualPositions) : "",
        WorstMajorQualPosition: qualPositions.length ? Math.max(...qualPositions) : "",
        AverageMajorQualPosition: average(qualPositions),
        AveragePositionChange: average(races.filter((row) => finished(row) && row.position && row.startingPosition).map((row) => row.startingPosition! - row.position!)),
        AveragePointsPerMajorRace: average(races.map((row) => row.points)),
        ScoringRatePercent: races.length ? Math.round(races.filter((row) => row.points > 0).length / races.length * 100) : 0,
      },
      RaceDetails: {
        TotalOvertakes: 0, AverageOvertakesPerRace: 0, TotalPositionsLost: 0, AveragePositionsLostPerRace: 0, BestMaxSpeed: 0,
        TotalLeadLaps: 0, TotalLeadDistance: 0, TotalLeadDistanceKm: 0,
        LapCompletionPercent: races.length ? Math.round(races.filter(finished).length / races.length * 100) : 0,
      },
      PenaltiesDetails: {
        DnfCount: races.filter((row) => row.status === "DNF" || row.status === "RETIRED").length,
        DsqCount: races.filter((row) => row.status === "DSQ").length,
        TotalPenaltyPoints: standing.penaltyPoints,
        TotalPenaltyTime: Math.round(races.reduce((sum, row) => sum + row.penaltyMs, 0) / 1000),
      },
      ParticipationDetails: { EventsParticipated: races.length },
      ChampionshipDetails: { IsChampionshipSecured: false, RoundsLeading: roundsLeading },
      Events: events.map((event, eventIndex) => {
        const row = event.race?.find((entry) => entry.driverId === id);
        const qual = event.qualifying?.find((entry) => entry.driverId === id);
        return {
          Event: eventObjects[eventIndex],
          RaceMajorPositionString: classifiedText(row),
          IsMajorRaceFastestLap: Boolean(row?.fastestLap),
          IsMajorQualPole: Boolean(qual && (qual.position === 1 || qual.polePosition)),
          Points: pointsValue(pointsIn(event, id, "driverId")),
        };
      }),
    };
  });

  const teamTotals = new Map(input.teams.map((standing) => [standing.team.id, standing.points]));
  const previousTeams = rankWithout(new Map(input.teams.map((standing) => [standing.team.id, pointsIn(last, standing.team.id, "teamId")])), teamTotals);
  const teamLeader = input.teams[0]?.points ?? 0;
  const Teams = input.teams.map((standing, index) => {
    const id = standing.team.id;
    const raceRows = completed.flatMap((event) => event.race!.filter((row) => row.teamId === id));
    const qualRows = events.flatMap((event) => (event.qualifying ?? []).filter((row) => row.teamId === id));
    const positions = raceRows.filter((row) => finished(row) && row.position).map((row) => row.position!);
    const qualPositions = qualRows.filter((row) => row.position).map((row) => row.position!);
    const teamDrivers = Drivers.filter((driver) => driver.Team.Name === standing.team.name).slice(0, 2);
    const above = input.teams[index - 1];
    return {
      Index: index,
      Position: standing.position,
      Points: pointsValue(standing.points),
      PointsToLeaderDiff: gapValue(index ? teamLeader - standing.points : null),
      PointsToAboveDiff: gapValue(above ? above.points - standing.points : null),
      PositionJump: (previousTeams.get(id) ?? standing.position) - standing.position,
      Team: {
        Name: standing.team.name, Color: standing.team.color, SecondaryColor: teamSecondaryColour(standing.team.color, standing.team.name), TertiaryColor: teamTextColour(standing.team.color), UniqueId: rltTeamUniqueId(standing.team.name),
        LogotypePath: assets.teamLogo(id), DarkLogotypePath: assets.teamDarkLogo?.(id) ?? assets.teamLogo(id), LightLogotypePath: assets.teamLightLogo?.(id) ?? assets.teamLogo(id),
      },
      Driver0: teamDrivers[0] ? { Driver: teamDrivers[0].Driver, SeatPosition: teamDrivers[0].SeatPosition } : null,
      Driver1: teamDrivers[1] ? { Driver: teamDrivers[1].Driver, SeatPosition: teamDrivers[1].SeatPosition } : null,
      CountP1: positions.filter((position) => position === 1).length,
      CountP2: positions.filter((position) => position === 2).length,
      CountP3: positions.filter((position) => position === 3).length,
      CountTop5: positions.filter((position) => position <= 5).length,
      CountTop10: positions.filter((position) => position <= 10).length,
      CountQualP1: qualPositions.filter((position) => position === 1).length,
      CountDnf: raceRows.filter((row) => !finished(row)).length,
      BestPos1: positions.length ? Math.min(...positions) : "",
      BestPosQual: qualPositions.length ? Math.min(...qualPositions) : "",
      RaceFastestLapCount: raceRows.filter((row) => row.fastestLap).length,
      RaceDriverDayCount: 0,
      PenaltyPoints: raceRows.reduce((sum, row) => sum + row.licensePoints, 0),
      EventsCount: completed.length,
      ChampionshipDetails: { IsChampionshipSecured: false },
      Events: events.map((event, eventIndex) => {
        const rows = (event.race ?? []).filter((row) => row.teamId === id && finished(row) && row.position);
        const best = rows.length ? Math.min(...rows.map((row) => row.position!)) : null;
        return { Event: eventObjects[eventIndex], RaceMajorPositionString: event.race?.length ? (best ? String(best) : "DNF") : "", Points: pointsValue(pointsIn(event, id, "teamId")) };
      }),
    };
  });

  return { Drivers, Teams, Events: eventObjects, LastEvent: lastEvent, RacingClass: null };
}

/** `Session` for QualResults layouts (classification, pole, fastest three). */
export function frlQualifyingSessionData(view: RaceResultsView, session: ResultSessionView, assets: FrlRltAssets, sprintRace: boolean) {
  const rows = [...session.results].sort((a, b) => ((a.finalPosition ?? a.position) || Infinity) - ((b.finalPosition ?? b.position) || Infinity));
  const date = new Date(view.race.scheduledAt);
  const track = rltCircuit(view.race.countryCode, view.race.circuit, view.race.name);
  const best = rows[0]?.qualifyingTimeMs ?? null;
  const seats = new Map<number, number>();
  const tyre = (compound: string | null) => {
    const text = (compound ?? "").toLowerCase();
    const type = /soft|weich/.test(text) ? "Soft" : /medium|mittel/.test(text) ? "Medium" : /hard|hart/.test(text) ? "Hard" : /inter/.test(text) ? "Intermediate" : /wet|regen/.test(text) ? "Wet" : "";
    return type ? { Type: type, Abbreviation: type[0] } : null;
  };
  const Drivers = rows.map((row: ResultRowView, index) => {
    const position = row.finalPosition ?? row.position ?? 0;
    const name = displayDriverName(row.driver.name);
    const [part1, part2] = displayNameParts(name);
    const seat = (seats.get(row.representedTeamId) ?? 0) + 1;
    seats.set(row.representedTeamId, seat);
    const logo = assets.teamLogo(row.representedTeam.id);
    const time = row.qualifyingTimeMs;
    const gap = time && best && position > 1 ? `+${rltTiming(time - best)}` : rltTiming(time);
    const penaltySeconds = Math.round(row.effectivePenaltyMs / 1000);
    return {
      Index: index, Position: position, PositionString: position ? String(position) : "",
      Status: row.status, GridPosition: row.startingPosition ?? position,
      Driver: {
        Name: name, DisplayName: name, DisplayNamePart1: part1, DisplayNamePart2: part2, IsDisplayNameMultiPart: Boolean(part1),
        RaceNumber: row.driver.number ? String(row.driver.number) : "", LogotypePath: assets.driverImage(row.driver.id),
        Nationality: { Code: row.driver.flag, LogotypePath: assets.flag(row.driver.flag) },
      },
      Team: {
        Name: row.representedTeam.name, Color: row.representedTeam.color, SecondaryColor: teamSecondaryColour(row.representedTeam.color, row.representedTeam.name), TertiaryColor: teamTextColour(row.representedTeam.color),
        UniqueId: rltTeamUniqueId(row.representedTeam.name),
        LogotypePath: logo, LightLogotypePath: assets.teamLightLogo?.(row.representedTeam.id) ?? logo, DarkLogotypePath: assets.teamDarkLogo?.(row.representedTeam.id) ?? logo,
      },
      SeatPosition: seat,
      Time: row.status === "FINISHED" ? gap : row.status,
      AbsoluteTime: rltTiming(time),
      FastestLapTime: rltTiming(time),
      FastestLapTyresInfo: tyre(row.tireCompound),
      LapsCount: row.qualifyingLaps || row.lapsCompleted || "",
      MaxSpeed: 0,
      FastestLapSector1: "", FastestLapSector2: "", FastestLapSector3: "",
      IsOverallFastestSector1: false, IsOverallFastestSector2: false, IsOverallFastestSector3: false,
      IsRaceFastestLap: index === 0,
      DriverPoints: pointsValue(row.racePoints + row.bonusPoints),
      PenaltyTimeStringLeftPart: penaltySeconds ? `+${penaltySeconds}` : "",
      PenaltyTimeStringRightPart: penaltySeconds ? " SEC" : "",
    };
  });
  return {
    SessionType: "Qualification",
    SessionTypeString: "Qualification",
    RaceType: sprintRace ? "Sprint" : "Main",
    Track: { Name: track.circuit, CircuitName: track.circuit, CountryName: track.country, Nation: { Code: view.race.countryCode ?? "" } },
    Drivers,
    DriversCount: Drivers.length,
    IsHaveRacingClass: false,
    RacingClass: null,
    Date: view.race.scheduledAt, DateLocal: view.race.scheduledAt,
  };
}
