/**
 * Racing League Tools (RLT) → archive. RLT keeps a league in a SQLite file
 * (e.g. "F1S7_1.db"): events (rounds), sessions (qualifying, sprint, race),
 * driver results and the points system. This turns one such file into archive
 * rows (one row per driver and round). Pure functions, runs in the browser.
 */
import { normalizeCountryCode } from "@/lib/countries";
import { SqliteDatabase, SqliteFormatError, type SqliteRow } from "./sqlite-reader";
import type { ArchiveRowDraft } from "./rows";

export class RltFormatError extends Error {}

const SESSION_RACE = 0;
const SESSION_QUALIFYING = 1;
const RACE_MAIN = 1;
const RACE_SPRINT = 2;
const STATUS_FINISHED = new Set([0, 3]);
const STATUS_DNF = 2;

export type RltDriverResult = {
  driver: string;
  team: string;
  /** Classified finishing position, null when out (DNF). */
  position: number | null;
  status: "FIN" | "DNF" | "DNS";
  points: number;
  sprintPoints: number;
  pole: boolean;
  fastestLap: boolean;
  countryCode: string | null;
};

export type RltRound = {
  round: number;
  race: string;
  date: string | null;
  sprint: boolean;
  results: RltDriverResult[];
};

export type RltSeason = {
  /** "Season 7" as named in RLT */
  name: string;
  seasonNumber: number | null;
  /** Guessed from the league name ("F1 S7" → F1) */
  league: string | null;
  rounds: RltRound[];
  /** Rounds without results yet (not raced) */
  openRounds: number;
  warnings: string[];
};

const num = (value: unknown): number => (typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN);
const str = (value: unknown): string => (typeof value === "string" ? value.replace(/ /g, " ").replace(/\s+/g, " ").trim() : "");

const COUNTRY_ALIASES: Record<string, string> = {
  "united states of america": "US", usa: "US", "united kingdom": "GB", "great britain": "GB", england: "GB", scotland: "GB", wales: "GB",
  turkey: "TR", türkiye: "TR", russia: "RU", "south korea": "KR", "korea, republic of": "KR", "czech republic": "CZ", czechia: "CZ",
  holland: "NL", "the netherlands": "NL", "ivory coast": "CI", "uae": "AE", "united arab emirates": "AE", macau: "MO", "hong kong": "HK",
  "bosnia and herzegovina": "BA", "north macedonia": "MK", macedonia: "MK", vietnam: "VN", "chinese taipei": "TW", taiwan: "TW",
};
let countryNames: Map<string, string> | null = null;

/** English country name (as RLT stores it) → ISO code, or null. */
export function isoFromCountryName(name: string): string | null {
  const key = name.trim().toLowerCase();
  if (!key) return null;
  if (COUNTRY_ALIASES[key]) return COUNTRY_ALIASES[key];
  if (!countryNames) {
    countryNames = new Map();
    try {
      const display = new Intl.DisplayNames(["en"], { type: "region" });
      for (let first = 65; first <= 90; first++) {
        for (let second = 65; second <= 90; second++) {
          const code = String.fromCharCode(first, second);
          const label = display.of(code);
          // Only current ISO codes (e.g. not the old "FX" for France), first match wins.
          if (label && label !== code && normalizeCountryCode(code) && !countryNames.has(label.toLowerCase())) countryNames.set(label.toLowerCase(), code);
        }
      }
    } catch {
      // Without Intl region names only the aliases above are known.
    }
  }
  return countryNames.get(key) ?? null;
}

/** "Season 7" / "S7" / "Saison 07" → 7 */
function seasonNumberFrom(...names: string[]): number | null {
  for (const name of names) {
    const match = /(?:season|saison|^s|\bs)\s*0*(\d{1,2})\b/i.exec(name);
    if (match) return Number(match[1]);
  }
  return null;
}

function leagueFrom(name: string): string | null {
  const match = /(?:^|[^a-z0-9])f\s*-?\s*([1-9])(?![0-9])/i.exec(name);
  return match ? `F${match[1]}` : null;
}

type PointsTable = Map<number, number>;

/** RLT points: per race type (main / sprint), falling back to the general table. Values are stored × 10. */
function pointsTables(db: SqliteDatabase, championshipId: number | null): (raceType: number) => PointsTable {
  const actions = db.hasTable("PointActions") ? db.rows("PointActions") : [];
  const relevant = actions.filter((row) => num(row.SessionType) === SESSION_RACE && (championshipId === null || row.ChampionshipId === null || num(row.ChampionshipId) === championshipId) && !str(row.ClassUniqueName));
  const tableFor = (raceType: number | null) => {
    const table: PointsTable = new Map();
    for (const row of relevant) {
      const type = row.RaceType === null ? null : num(row.RaceType);
      if (type !== raceType) continue;
      const position = num(row.ActionType) + 1;
      if (position >= 1 && position <= 60) table.set(position, num(row.DriverPointsRaw) / 10);
    }
    return table;
  };
  const general = tableFor(null);
  return (raceType: number) => {
    const specific = tableFor(raceType);
    return specific.size ? specific : general;
  };
}

/** Reads every season with results from an RLT database file. */
export function readRltDatabase(bytes: Uint8Array): RltSeason[] {
  let db: SqliteDatabase;
  try {
    db = new SqliteDatabase(bytes);
  } catch (error: unknown) {
    throw new RltFormatError(error instanceof SqliteFormatError ? error.message : "Die Datei konnte nicht gelesen werden.");
  }
  for (const table of ["Seasons", "Events", "SessionResults", "DriverSessions"]) {
    if (!db.hasTable(table)) throw new RltFormatError("Das ist keine Racing-League-Tools-Datenbank.");
  }
  const settings = new Map((db.hasTable("LeagueSettings") ? db.rows("LeagueSettings") : []).map((row) => [str(row.Name), str(row.Value)]));
  const leagueName = settings.get("LeagueName") ?? "";
  const drivers = new Map((db.hasTable("Drivers") ? db.rows("Drivers") : []).map((row) => [num(row.Id), row]));
  const nations = new Map((db.hasTable("Nationalities") ? db.rows("Nationalities") : []).map((row) => [num(row.Id), str(row.Name)]));
  const teams = new Map((db.hasTable("Teams") ? db.rows("Teams") : []).map((row) => [num(row.Id), str(row.Name)]));
  const tracks = new Map((db.hasTable("Tracks") ? db.rows("Tracks") : []).map((row) => [num(row.Id), row]));
  const sessions = db.rows("SessionResults").filter((row) => row.EventId !== null && !num(row.IsSkip));
  const results = new Map<number, SqliteRow[]>();
  for (const row of db.rows("DriverSessions")) {
    const id = num(row.SessionResultId);
    results.set(id, [...(results.get(id) ?? []), row]);
  }
  const events = db.rows("Events");

  const driverName = (row: SqliteRow) => {
    const profile = drivers.get(num(row.DriverId));
    return str(profile?.Name) || str(row.DriverName) || str(row.DriverNameIngame);
  };
  const countryOf = (row: SqliteRow) => {
    const profile = drivers.get(num(row.DriverId));
    const nation = profile ? nations.get(num(profile.NationId)) : undefined;
    return nation ? isoFromCountryName(nation) : null;
  };

  return db.rows("Seasons").map((season) => {
    const seasonId = num(season.Id);
    const name = str(season.Name) || str(season.FullName) || leagueName || `Saison ${seasonId}`;
    const pointsFor = pointsTables(db, season.ChampionshipId === null ? null : num(season.ChampionshipId));
    const warnings: string[] = [];
    if (str(season.UserStandingsCorrectionsRaw) || str(season.DriverPointsSpecialRaw)) warnings.push("In RLT gibt es manuelle Punktkorrekturen – die werden nicht übernommen.");
    const seasonEvents = events
      .filter((event) => num(event.SeasonId) === seasonId)
      .sort((a, b) => str(a.Date).localeCompare(str(b.Date)) || num(a.Id) - num(b.Id));
    const rounds: RltRound[] = [];
    let openRounds = 0;
    const unknownStatus = new Set<number>();
    seasonEvents.forEach((event, index) => {
      const eventSessions = sessions.filter((row) => num(row.EventId) === num(event.Id));
      const races = eventSessions.filter((row) => num(row.SessionType) === SESSION_RACE && (results.get(num(row.Id))?.length ?? 0) > 0);
      const main = races.find((row) => num(row.RaceType) === RACE_MAIN)
        ?? races.filter((row) => num(row.RaceType) !== RACE_SPRINT).sort((a, b) => num(b.SessionPosition) - num(a.SessionPosition))[0];
      if (!main) {
        openRounds += 1;
        return;
      }
      const sprint = races.find((row) => num(row.RaceType) === RACE_SPRINT && row !== main) ?? null;
      const track = tracks.get(num(event.TrackId) || num(main.TrackId));
      const circuit = str(track?.CircuitName) || str(main.TrackNameOrigin) || str(event.Name);
      const race = str(event.FullName) || str(event.Name) || (circuit ? `${circuit} Grand Prix` : `Runde ${index + 1}`);

      // Finishing order = RLT position; DNFs are out, everyone else is classified in that order.
      const classify = (session: SqliteRow, raceType: number) => {
        const table = pointsFor(raceType);
        let rank = 0;
        // Empty grid slots (no driver, 0 laps) are left out.
        return [...(results.get(num(session.Id)) ?? [])]
          .filter((row) => driverName(row) !== "")
          .sort((a, b) => num(a.Position) - num(b.Position))
          .map((row) => {
            const status = num(row.Status);
            const finished = STATUS_FINISHED.has(status);
            if (!finished && status !== STATUS_DNF) unknownStatus.add(status);
            const position = finished ? ++rank : null;
            return { row, position, points: position ? table.get(position) ?? 0 : 0 };
          });
      };
      const mainRows = classify(main, num(main.RaceType) || RACE_MAIN);
      const sprintRows = sprint ? classify(sprint, RACE_SPRINT) : [];

      // Pole: P1 of the last qualifying before the main race.
      const qualifying = eventSessions
        .filter((row) => num(row.SessionType) === SESSION_QUALIFYING && num(row.SessionPosition) < num(main.SessionPosition))
        .sort((a, b) => num(b.SessionPosition) - num(a.SessionPosition))
        .find((row) => (results.get(num(row.Id)) ?? []).some((result) => num(result.Position) === 1));
      const poleRow = qualifying ? (results.get(num(qualifying.Id)) ?? []).find((result) => num(result.Position) === 1) : undefined;
      const poleKey = poleRow ? driverName(poleRow).toLowerCase() : null;

      // Fastest lap: as stored on the session, else the quickest lap of the field.
      let fastestKey = main.FastestLapDriverId !== null && num(main.FastestLapDriverId) > 0
        ? mainRows.find(({ row }) => num(row.DriverId) === num(main.FastestLapDriverId))?.row
        : undefined;
      if (!fastestKey) {
        fastestKey = mainRows
          .map(({ row }) => row)
          .filter((row) => num(row.FastestLapTimeInt) > 0)
          .sort((a, b) => num(a.FastestLapTimeInt) - num(b.FastestLapTimeInt))[0];
      }
      const fastestName = fastestKey ? driverName(fastestKey).toLowerCase() : null;

      const sprintByName = new Map(sprintRows.map((entry) => [driverName(entry.row).toLowerCase(), entry]));
      const out: RltDriverResult[] = mainRows.map(({ row, position, points }) => {
        const name = driverName(row);
        const sprintPoints = sprintByName.get(name.toLowerCase())?.points ?? 0;
        sprintByName.delete(name.toLowerCase());
        return {
          driver: name,
          team: str(row.TeamName) || teams.get(num(row.TeamId)) || "",
          position,
          status: position ? "FIN" : "DNF",
          points,
          sprintPoints,
          pole: poleKey === name.toLowerCase(),
          fastestLap: fastestName === name.toLowerCase(),
          countryCode: countryOf(row),
        };
      });
      // Drove the sprint but not the race: keep their sprint points.
      for (const { row, points } of sprintByName.values()) {
        out.push({ driver: driverName(row), team: str(row.TeamName) || teams.get(num(row.TeamId)) || "", position: null, status: "DNS", points: 0, sprintPoints: points, pole: false, fastestLap: false, countryCode: countryOf(row) });
      }
      rounds.push({ round: index + 1, race, date: str(event.Date) || null, sprint: Boolean(sprint), results: out });
    });
    if (unknownStatus.size) warnings.push(`Unbekannter Status in RLT (${[...unknownStatus].join(", ")}) – als Ausfall gewertet.`);
    if (rounds.some((round) => round.sprint)) warnings.push("Sprintpunkte werden zu den Punkten des Hauptrennens dazugezählt (Siege/Podien zählen nur im Hauptrennen).");
    return { name, seasonNumber: seasonNumberFrom(name, leagueName), league: leagueFrom(leagueName) ?? leagueFrom(name), rounds, openRounds, warnings };
  }).filter((season) => season.rounds.length > 0);
}

/** Archive table rows for one RLT season (points = race + sprint, as RLT counts them). */
export function rltArchiveDrafts(season: RltSeason, target: { season: string; league: string }): { rows: ArchiveRowDraft[]; countries: Record<string, string> } {
  const rows: ArchiveRowDraft[] = [];
  const countries: Record<string, string> = {};
  for (const round of season.rounds) {
    for (const result of round.results) {
      rows.push({
        season: target.season,
        league: target.league,
        round: String(round.round),
        race: round.race,
        position: result.position ? String(result.position) : result.status,
        driver: result.driver,
        team: result.team,
        pole: result.pole,
        fastestLap: result.fastestLap,
        points: String(Math.round((result.points + result.sprintPoints) * 100) / 100),
      });
      if (result.countryCode) countries[result.driver] = result.countryCode;
    }
  }
  return { rows, countries };
}
