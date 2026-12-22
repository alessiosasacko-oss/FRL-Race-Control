/**
 * Turns FRL race results into the data objects an RLT layout expects
 * (`Session`, `Season`, `Event`). Pure: images are referenced as `asset:` keys,
 * the caller loads them.
 */
import type { RaceResultsView, ResultRowView, ResultSessionView } from "@/lib/championship/types";
import { displayDriverName } from "@/lib/archive/rows";
import { applyGridPenalties } from "@/lib/championship/grid-penalty";

export type RltPoints = {
  IntValue: number; RawValue: number; FloatValue: number; StringValue: string;
  ZeroEmptyStringValue: string; LocalizedStringValue: string; ZeroEmptyLocalizedStringValue: string; Value: string;
  toString(): string;
};

/** RLT's PointsValue: "11.5" style strings, empty when zero for `Value`. */
export function pointsValue(points: number): RltPoints {
  const text = Number.isInteger(points) ? String(points) : points.toFixed(1);
  const local = text.replace(".", ",");
  return {
    IntValue: Math.round(points), RawValue: Math.round(points * 10), FloatValue: points, StringValue: text,
    ZeroEmptyStringValue: points ? text : "", LocalizedStringValue: local, ZeroEmptyLocalizedStringValue: points ? local : "",
    Value: points ? text : "",
    toString() { return points ? text : ""; },
  };
}

/** "1:31:44.742", "1:32.608", "4.123" – the timing format RLT prints. */
export function rltTiming(milliseconds: number | null | undefined): string {
  if (milliseconds === null || milliseconds === undefined || milliseconds <= 0) return "";
  const total = milliseconds / 1000;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total - hours * 3600) / 60);
  const seconds = total - hours * 3600 - minutes * 60;
  const secondsText = seconds.toFixed(3);
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${secondsText.padStart(6, "0")}`;
  if (minutes > 0) return `${minutes}:${secondsText.padStart(6, "0")}`;
  return secondsText;
}

/**
 * RLT names circuits by place ("Baku", "Jeddah"); the theme's localisation keys
 * ("BAKU GRAND PRIX") depend on it.
 */
const CIRCUITS_BY_COUNTRY: Record<string, { circuit: string; country: string }> = {
  BH: { circuit: "Bahrain", country: "Bahrain" }, SA: { circuit: "Jeddah", country: "Saudi Arabia" },
  AU: { circuit: "Melbourne", country: "Australia" }, JP: { circuit: "Suzuka", country: "Japan" },
  CN: { circuit: "Shanghai", country: "China" }, MC: { circuit: "Monaco", country: "Monaco" },
  CA: { circuit: "Montreal", country: "Canada" }, ES: { circuit: "Barcelona", country: "Spain" },
  AT: { circuit: "Spielberg", country: "Austria" }, GB: { circuit: "Silverstone", country: "Great Britain" },
  HU: { circuit: "Hungaroring", country: "Hungary" }, BE: { circuit: "Spa-Francorchamps", country: "Belgium" },
  NL: { circuit: "Zandvoort", country: "Netherlands" }, AZ: { circuit: "Baku", country: "Azerbaijan" },
  SG: { circuit: "Marina Bay", country: "Singapore" }, MX: { circuit: "Mexico", country: "Mexico" },
  BR: { circuit: "Interlagos", country: "Brazil" }, QA: { circuit: "Losail", country: "Qatar" },
  AE: { circuit: "Yas Marina", country: "United Arab Emirates" }, FR: { circuit: "Paul Ricard", country: "France" },
  PT: { circuit: "Portimão", country: "Portugal" },
};

export function rltCircuit(countryCode: string | null | undefined, ...names: Array<string | null | undefined>) {
  const text = names.filter(Boolean).join(" ").toLowerCase();
  const code = (countryCode ?? "").toUpperCase();
  if (code === "US") {
    if (/miami/.test(text)) return { circuit: "Miami", country: "United States of America" };
    if (/vegas/.test(text)) return { circuit: "Las Vegas", country: "United States of America" };
    return { circuit: "Austin", country: "United States of America" };
  }
  if (code === "IT") return /imola|emilia|enzo/.test(text) ? { circuit: "Imola", country: "Italy" } : { circuit: "Monza", country: "Italy" };
  if (code === "ES" && /madrid|madring/.test(text)) return { circuit: "Madrid", country: "Spain" };
  return CIRCUITS_BY_COUNTRY[code] ?? { circuit: names.find(Boolean) ?? "", country: "" };
}

/** Black or white, whichever reads better on the colour (WCAG contrast); RLT's "tertiary" text colour. */
export function readableOn(color: string | null | undefined): "#000000" | "#FFFFFF" {
  const match = /^#?([0-9a-f]{6})$/i.exec((color ?? "").trim());
  if (!match) return "#FFFFFF";
  const value = parseInt(match[1], 16);
  const channel = (byte: number) => { const c = byte / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const l = 0.2126 * channel((value >> 16) & 255) + 0.7152 * channel((value >> 8) & 255) + 0.0722 * channel(value & 255);
  return (l + 0.05) / 0.05 >= 1.05 / (l + 0.05) ? "#000000" : "#FFFFFF";
}

/**
 * Text colour on a team's colour, the way RLT's team data has it: black on bright and warm
 * colours (Ferrari red, McLaren orange, Mercedes turquoise, Haas grey), white on dark and blue
 * ones (Red Bull, Alpine, Audi). Black wins as soon as it reads well (contrast ≥ 4).
 */
export function teamTextColour(color: string | null | undefined): "#000000" | "#FFFFFF" {
  const match = /^#?([0-9a-f]{6})$/i.exec((color ?? "").trim());
  if (!match) return "#FFFFFF";
  const value = parseInt(match[1], 16);
  const r = (value >> 16) & 255, g = (value >> 8) & 255, b = value & 255;
  const channel = (byte: number) => { const c = byte / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const l = 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  const blue = b > r && b > g;
  if (blue && l < 0.3) return "#FFFFFF";
  return (l + 0.05) / 0.05 >= 4 ? "#000000" : "#FFFFFF";
}

/**
 * Second team colour for the theme's stripes and gradients (pole background). RLT's team data has
 * one per team (Ferrari: yellow on red); the app keeps only one colour, so Ferrari gets its yellow
 * and every other team a brighter shade of its colour turned slightly towards yellow.
 */
export function teamSecondaryColour(color: string | null | undefined, teamName = ""): string {
  if (rltTeamUniqueId(teamName).startsWith("ferrari.")) return "#FFC800";
  const match = /^#?([0-9a-f]{6})$/i.exec((color ?? "").trim());
  if (!match) return color ?? "#FFFFFF";
  const value = parseInt(match[1], 16);
  const r = ((value >> 16) & 255) / 255, g = ((value >> 8) & 255) / 255, b = (value & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  let h = 0;
  const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  // Towards yellow (60°) by up to 15°, and 15 % lighter.
  const delta = ((60 - h + 540) % 360) - 180;
  const hue = (h + Math.max(-15, Math.min(15, delta)) + 360) % 360;
  const light = Math.min(0.85, l + 0.15);
  const c = (1 - Math.abs(2 * light - 1)) * sat, x = c * (1 - Math.abs(((hue / 60) % 2) - 1)), m = light - c / 2;
  const [r1, g1, b1] = hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
  const hex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, "0");
  return `#${hex(r1)}${hex(g1)}${hex(b1)}`.toUpperCase();
}

/**
 * RLT team ids of the F1 2026 grid; themes key avatars and logos by them ("mclaren.2026"). The year
 * is the grid's, not the season's: FRL drives the 2026 cars whatever year a season runs in.
 * Team names are checked before engine names ("Cadillac Ferrari", "Williams Mercedes").
 */
export function rltTeamUniqueId(name: string, year = 2026): string {
  const text = name.toLowerCase();
  const id = /racing bulls|visa cash app|\brb\b/.test(text) ? "racing.bulls"
    : /red bull/.test(text) ? "red.bull"
    : /cadillac/.test(text) ? "cadillac"
    : /haas/.test(text) ? "haas"
    : /mclaren/.test(text) ? "mclaren"
    : /aston/.test(text) ? "aston.martin"
    : /alpine/.test(text) ? "alpine"
    : /williams/.test(text) ? "williams"
    : /audi|sauber/.test(text) ? "audi"
    : /mercedes/.test(text) ? "mercedes"
    : /ferrari/.test(text) ? "ferrari"
    : text.replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "");
  return `${id}.${year}`;
}

/** "Fatih Sultan Mehmet" → ["Fatih Sultan", "Mehmet"]: RLT prints part 2 in capitals. */
export function displayNameParts(name: string): [string, string] {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return ["", words[0] ?? ""];
  return [words.slice(0, -1).join(" "), words[words.length - 1]];
}

const STATUS: Record<string, string> = { FINISHED: "Finished", DNF: "DNF", RETIRED: "DNF", DNS: "DNS", DSQ: "DSQ" };

export type FrlRltAssets = {
  teamLogo(teamId: number): string | null;
  teamDarkLogo?(teamId: number): string | null;
  /** White logo for dark backgrounds, where the theme has one. */
  teamLightLogo?(teamId: number): string | null;
  flag(driverFlag: string): string | null;
  driverImage(driverId: number): string | null;
  frlLogo: string | null;
  /** Logo of the league's championship (F1 … F6); falls back to the FRL logo. */
  leagueLogo?: string | null;
};

function rowPosition(row: ResultRowView) {
  return row.finalPosition ?? row.position ?? 0;
}

function sessionTime(row: ResultRowView, position: number, winner: ResultRowView | null) {
  if (row.status === "DSQ") return "DSQ";
  if (row.status === "DNS") return "DNS";
  if (row.status === "DNF" || row.status === "RETIRED") return "DNF";
  if (position === 1 || row === winner) return rltTiming(row.adjustedTimeMs ?? row.totalTimeMs);
  if (row.lapsBehind) return `+${row.lapsBehind} ${row.lapsBehind === 1 ? "LAP" : "LAPS"}`;
  if (row.gapToWinnerMs !== null && row.gapToWinnerMs !== undefined) return `+${rltTiming(row.gapToWinnerMs)}`;
  return "";
}

/** Data roots for the RLT `RaceResults` render type. */
export function frlRaceSessionData(view: RaceResultsView, session: ResultSessionView, assets: FrlRltAssets, accentColor: string) {
  const race = view.race;
  const classified = [...session.results].sort((a, b) => (rowPosition(a) || Infinity) - (rowPosition(b) || Infinity) || a.driverId - b.driverId);
  const winner = classified.find((row) => rowPosition(row) === 1) ?? null;
  const date = new Date(race.scheduledAt);
  const track = rltCircuit(race.countryCode, race.circuit, race.name);
  const teamSeats = new Map<number, number>();
  // Grid from the published qualifying (with grid penalties) – stored grids can be out of date
  // (e.g. filled before unregistered drivers got their profile); the stored one is the fallback.
  const qualifying = view.sessions.find((value) => value.session === "QUALIFYING" && value.publicationStatus === "PUBLISHED");
  const qualifyingGrid = applyGridPenalties((qualifying?.results ?? []).flatMap((row) => {
    const position = row.finalPosition ?? row.position;
    return position ? [{ driverId: row.driverId, position, gridPenalty: row.gridPenalty }] : [];
  }));
  const gridOf = (row: ResultRowView) => qualifyingGrid.get(row.driverId) ?? row.startingPosition ?? null;
  // No laps entered (screenshots): leave the column empty instead of "0".
  const lapsKnown = session.results.some((row) => row.lapsCompleted > 0);
  const driverObject = (row: ResultRowView) => {
    const name = displayDriverName(row.driver.name);
    const [part1, part2] = displayNameParts(name);
    return {
    Name: name,
    DisplayName: name,
    DisplayNamePart1: part1,
    DisplayNamePart2: part2,
    IsDisplayNameMultiPart: Boolean(part1),
    FirstName: part1,
    LastName: part2,
    RealName: null,
    InGameName: null,
    RaceNumber: row.driver.number ? String(row.driver.number) : "",
    LogotypePath: assets.driverImage(row.driver.id),
    Nationality: { Name: "", Code: row.driver.flag, LogotypePath: assets.flag(row.driver.flag) },
    BadgeText: "",
    BadgeImages: [],
    };
  };
  const drivers = classified.map((row, index) => {
    const position = rowPosition(row);
    const points = row.racePoints + row.bonusPoints;
    const seat = (teamSeats.get(row.representedTeamId) ?? 0) + 1;
    teamSeats.set(row.representedTeamId, seat);
    const logo = assets.teamLogo(row.representedTeam.id);
    const darkLogo = assets.teamDarkLogo?.(row.representedTeam.id) ?? logo;
    const penaltySeconds = Math.round(row.effectivePenaltyMs / 1000);
    return {
      Index: index,
      Position: position,
      PositionString: position ? String(position) : "",
      PositionIncludeStatus: row.status === "FINISHED" ? String(position) : STATUS[row.status] ?? String(position),
      ClassificationPosition: position,
      Status: STATUS[row.status] ?? "Finished",
      IsFinished: row.status === "FINISHED",
      Driver: driverObject(row),
      Team: {
        Name: row.representedTeam.name,
        UniqueId: rltTeamUniqueId(row.representedTeam.name),
        FullName: row.representedTeam.name,
        Abbreviation: row.representedTeam.shortName,
        Color: row.representedTeam.color,
        SecondaryColor: teamSecondaryColour(row.representedTeam.color, row.representedTeam.name),
        TertiaryColor: teamTextColour(row.representedTeam.color),
        LogotypePath: logo, LightLogotypePath: assets.teamLightLogo?.(row.representedTeam.id) ?? logo, DarkLogotypePath: darkLogo, AlternativeLogotypePath: logo, DefaultLogotypePath: logo,
      },
      SeatPosition: seat,
      Time: sessionTime(row, position, winner),
      TimeMs: row.adjustedTimeMs ?? row.totalTimeMs ?? 0,
      AbsoluteTime: rltTiming(row.adjustedTimeMs ?? row.totalTimeMs),
      FastestLapTime: rltTiming(row.fastestLapMs),
      FastestLapTimeMs: row.fastestLapMs ?? 0,
      IsRaceFastestLap: row.fastestLap,
      IsRaceDriverOfDay: false,
      DriverPoints: pointsValue(points),
      DriverPointsString: points ? pointsValue(points).StringValue : "",
      TeamPoints: pointsValue(row.teamPoints),
      TeamPointsString: row.teamPoints ? pointsValue(row.teamPoints).StringValue : "",
      LapsCount: lapsKnown ? row.lapsCompleted : "",
      GridPosition: gridOf(row) ?? 0,
      PositionJump: gridOf(row) && position && row.status === "FINISHED" ? gridOf(row)! - position : 0,
      PitsCount: 0, MaxSpeed: 0, OvertakesCount: 0, Stints: [],
      PenaltyTimeTotal: penaltySeconds, PenaltyTimeStewards: penaltySeconds, PenaltyTimeIngame: 0,
      PenaltyTimeStringLeftPart: penaltySeconds ? `+${penaltySeconds}` : "",
      PenaltyTimeStringRightPart: penaltySeconds ? " SEC" : "",
      LosePositionsCount: 0, LeadLaps: 0, LeadDistance: 0, RaceDistancePercentage: row.lapsCompleted && session.results.length ? 100 : 0,
      TyresInfo: null,
      PenaltyPoints: row.licensePoints,
      RaceNumber: row.driver.number ? String(row.driver.number) : "",
      IsHaveRaceNumber: Boolean(row.driver.number),
    };
  });
  const fastest = classified.find((row) => row.fastestLap) ?? null;
  const fastestBonus = fastest?.bonusPoints ?? 0;
  const league = race.season.league;
  const sprint = session.session === "SPRINT";
  const Session = {
    SessionType: "Race",
    RaceType: sprint ? "Sprint" : "Main",
    SessionTypeString: sprint ? "Sprint" : "Race",
    Track: { Name: track.circuit, CircuitName: track.circuit, CountryName: track.country, Nation: { Code: race.countryCode ?? "" } },
    Drivers: drivers,
    DriversCount: drivers.length,
    FastestLapDriver: fastest ? driverObject(fastest) : null,
    FastestLapTime: fastest ? rltTiming(fastest.fastestLapMs) : "",
    FastestLapTimeMs: fastest?.fastestLapMs ?? 0,
    FastestLapNumLap: 0,
    IsLiveData: false,
    IsRaceFastestLapCanBeAwardedPoints: fastestBonus > 0,
    RaceFastestLapAwardedDriverPoints: pointsValue(fastestBonus),
    DriverDayDriver: null,
    Date: race.scheduledAt, DateLocal: race.scheduledAt, DateGmt: race.scheduledAt,
    IsMajorTypeRace: !sprint,
    TotalLaps: Math.max(0, ...classified.map((row) => row.lapsCompleted)),
    MostLapsLedCount: 0,
    IsHaveRacingClass: false,
    RacingClass: null,
  };
  const Season = frlSeasonObject({ leagueCode: league.code, seasonName: race.season.name, year: date.getUTCFullYear(), round: race.round }, accentColor, assets.frlLogo, assets.leagueLogo ?? null);
  const Event = { Name: race.name, Track: Session.Track, Date: race.scheduledAt, DateLocal: race.scheduledAt, RoundNumber: race.round, Position: race.round, IsChampionshipStatus: true };
  return { Session, Season, Event };
}

/** RLT `Season`: names, league colours and the league's F-logo (else the FRL logo) as championship logo. */
export function frlSeasonObject(input: { leagueCode: string; seasonName: string; year: number; round: number }, accentColor: string, frlLogo: string | null, leagueLogo: string | null = null) {
  const championship = leagueLogo ?? frlLogo;
  return {
    // The league's F-logo sits next to the title, so the name is the season alone ("Season 7"), as in RLT.
    Name: input.seasonName.trim(),
    FullName: input.seasonName,
    Year: input.year,
    LineupsBasedType: "Teams",
    Color: accentColor,
    SecondaryColor: accentColor,
    TertiaryColor: readableOn(accentColor),
    // Championship logo = the league's own F-logo (FRL logo as fallback). Each layout sizes this slot itself;
    // LeagueInfo.LeagueLogo would force one fixed height on every layout, so it stays empty.
    Championship: { Name: input.leagueCode, LogotypePath: championship, DarkLogotypePath: championship, LightLogotypePath: championship },
    LeagueInfo: { LeagueName: "Formula Racing League", LeagueShortName: "FRL", LeagueLogo: null },
    MainLeagueCategory: { Name: input.leagueCode, ShortName: input.leagueCode, Color: accentColor, SecondaryColor: "#FFFFFF" },
    SeasonCurrentNumberEventExcludingNonChampionship: input.round,
  };
}
