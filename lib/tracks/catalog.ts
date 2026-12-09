/**
 * FRL track package: every circuit of the F1 25 game (2025 calendar, Madring
 * from the 2026 season pack, three reverse layouts) with official name,
 * country, length, the league's lap count (50 % race distance in the game),
 * Straight Mode zones (F1 2026), corners, city, first F1 race and flag colours.
 * Pure data + matching – no database access.
 */

export type CatalogTrack = {
  name: string;
  /** Other names the league may already use (matched case- and accent-insensitive). */
  aliases: string[];
  countryCode: string;
  city: string;
  lengthKm: number;
  /** Laps of the real Grand Prix (100 %). */
  raceLaps: number;
  /** Straight Mode zones (F1 2026, set by the FIA). */
  smZones: number | null;
  /** True where 2026 had no FIA figure (Jeddah, Imola, reverse layouts): estimated from the former DRS zones / the normal layout. */
  smEstimated?: boolean;
  /** Side of the grid the pole sitter starts on (real F1); null for the reverse layouts. */
  poleSide: "LEFT" | "RIGHT" | null;
  /** Time lost for a pit stop drive-through in seconds (real F1 reference, the game is similar). */
  pitLossS: number | null;
  /** Longest straight in metres (one source for all circuits, so they compare). */
  longestStraightM: number | null;
  corners: number;
  /** Year of the first Formula 1 race on this circuit. */
  firstGrandPrix: number;
  primaryColor: string;
  secondaryColor: string;
  reverse?: boolean;
};

export const TRACK_CATALOG: CatalogTrack[] = [
  { name: "Bahrain International Circuit", aliases: ["Bahrain", "Sakhir", "Bahrain GP"], countryCode: "BH", city: "Sakhir", lengthKm: 5.412, raceLaps: 57, smZones: 4, corners: 15, poleSide: "RIGHT", pitLossS: 22.5, longestStraightM: 1090, firstGrandPrix: 2004, primaryColor: "#CE1126", secondaryColor: "#F2F2F2" },
  { name: "Jeddah Corniche Circuit", aliases: ["Jeddah", "Dschidda", "Saudi Arabien", "Saudi-Arabien", "Saudi Arabia"], countryCode: "SA", city: "Dschidda", lengthKm: 6.174, raceLaps: 50, smZones: 4, smEstimated: true, corners: 27, poleSide: "RIGHT", pitLossS: 18.0, longestStraightM: 1200, firstGrandPrix: 2021, primaryColor: "#006C35", secondaryColor: "#E8F5EE" },
  { name: "Albert Park Circuit", aliases: ["Albert Park", "Melbourne", "Australien", "Australia"], countryCode: "AU", city: "Melbourne", lengthKm: 5.278, raceLaps: 58, smZones: 5, corners: 14, poleSide: "LEFT", pitLossS: 21.5, longestStraightM: 850, firstGrandPrix: 1996, primaryColor: "#00843D", secondaryColor: "#FFCD00" },
  { name: "Suzuka International Racing Course", aliases: ["Suzuka", "Suzuka Circuit", "Japan"], countryCode: "JP", city: "Suzuka", lengthKm: 5.807, raceLaps: 53, smZones: 2, corners: 18, poleSide: "LEFT", pitLossS: 22.0, longestStraightM: 1250, firstGrandPrix: 1987, primaryColor: "#BC002D", secondaryColor: "#F5F5F5" },
  { name: "Shanghai International Circuit", aliases: ["Shanghai", "China"], countryCode: "CN", city: "Shanghai", lengthKm: 5.451, raceLaps: 56, smZones: 4, corners: 16, poleSide: "RIGHT", pitLossS: 21.0, longestStraightM: 1200, firstGrandPrix: 2004, primaryColor: "#DE2910", secondaryColor: "#FFDE00" },
  { name: "Miami International Autodrome", aliases: ["Miami"], countryCode: "US", city: "Miami Gardens", lengthKm: 5.412, raceLaps: 57, smZones: 3, corners: 19, poleSide: "LEFT", pitLossS: 20.0, longestStraightM: 1050, firstGrandPrix: 2022, primaryColor: "#00A3AD", secondaryColor: "#F25C9B" },
  { name: "Autodromo Internazionale Enzo e Dino Ferrari", aliases: ["Imola", "Emilia-Romagna", "Emilia Romagna", "Enzo e Dino Ferrari"], countryCode: "IT", city: "Imola", lengthKm: 4.909, raceLaps: 63, smZones: 2, smEstimated: true, corners: 19, poleSide: "LEFT", pitLossS: 27.0, longestStraightM: null, firstGrandPrix: 1980, primaryColor: "#CE2B37", secondaryColor: "#009246" },
  { name: "Circuit de Monaco", aliases: ["Monaco", "Monte Carlo", "Monte-Carlo"], countryCode: "MC", city: "Monte-Carlo", lengthKm: 3.337, raceLaps: 78, smZones: 0, corners: 19, poleSide: "LEFT", pitLossS: 23.0, longestStraightM: 350, firstGrandPrix: 1950, primaryColor: "#CE1126", secondaryColor: "#F5F5F5" },
  { name: "Circuit Gilles Villeneuve", aliases: ["Montreal", "Montréal", "Kanada", "Canada", "Gilles Villeneuve"], countryCode: "CA", city: "Montréal", lengthKm: 4.361, raceLaps: 70, smZones: 3, corners: 14, poleSide: "LEFT", pitLossS: 17.5, longestStraightM: 1064, firstGrandPrix: 1978, primaryColor: "#D80621", secondaryColor: "#F5F5F5" },
  { name: "Circuit de Barcelona-Catalunya", aliases: ["Barcelona", "Catalunya", "Spanien", "Spain", "Montmeló"], countryCode: "ES", city: "Montmeló", lengthKm: 4.657, raceLaps: 66, smZones: 4, corners: 14, poleSide: "LEFT", pitLossS: 22.5, longestStraightM: 1047, firstGrandPrix: 1991, primaryColor: "#AA151B", secondaryColor: "#F1BF00" },
  { name: "Red Bull Ring", aliases: ["Spielberg", "Österreich", "Oesterreich", "Austria"], countryCode: "AT", city: "Spielberg", lengthKm: 4.318, raceLaps: 71, smZones: 4, corners: 10, poleSide: "LEFT", pitLossS: 20.0, longestStraightM: 700, firstGrandPrix: 1970, primaryColor: "#ED2939", secondaryColor: "#F5F5F5" },
  { name: "Silverstone Circuit", aliases: ["Silverstone", "Großbritannien", "Grossbritannien", "Great Britain", "British"], countryCode: "GB", city: "Silverstone", lengthKm: 5.891, raceLaps: 52, smZones: 4, corners: 18, poleSide: "LEFT", pitLossS: 20.0, longestStraightM: 760, firstGrandPrix: 1950, primaryColor: "#012169", secondaryColor: "#C8102E" },
  { name: "Hungaroring", aliases: ["Ungarn", "Hungary", "Budapest", "Mogyoród"], countryCode: "HU", city: "Mogyoród", lengthKm: 4.381, raceLaps: 70, smZones: 4, corners: 14, poleSide: "LEFT", pitLossS: 21.0, longestStraightM: 700, firstGrandPrix: 1986, primaryColor: "#CD2A3E", secondaryColor: "#436F4D" },
  { name: "Circuit de Spa-Francorchamps", aliases: ["Spa", "Spa-Francorchamps", "Belgien", "Belgium"], countryCode: "BE", city: "Stavelot", lengthKm: 7.004, raceLaps: 44, smZones: 5, corners: 19, poleSide: "LEFT", pitLossS: 19.0, longestStraightM: 700, firstGrandPrix: 1950, primaryColor: "#EF3340", secondaryColor: "#FDDA24" },
  { name: "Circuit Zandvoort", aliases: ["Zandvoort", "Niederlande", "Netherlands", "Holland", "Dutch"], countryCode: "NL", city: "Zandvoort", lengthKm: 4.259, raceLaps: 72, smZones: 2, corners: 14, poleSide: "LEFT", pitLossS: 20.0, longestStraightM: 800, firstGrandPrix: 1952, primaryColor: "#FF6B00", secondaryColor: "#21468B" },
  { name: "Autodromo Nazionale Monza", aliases: ["Monza", "Italien", "Italy"], countryCode: "IT", city: "Monza", lengthKm: 5.793, raceLaps: 53, smZones: 4, corners: 11, poleSide: "LEFT", pitLossS: 23.0, longestStraightM: 1150, firstGrandPrix: 1950, primaryColor: "#009246", secondaryColor: "#CE2B37" },
  { name: "Baku City Circuit", aliases: ["Baku", "Aserbaidschan", "Azerbaijan", "Baku GP"], countryCode: "AZ", city: "Baku", lengthKm: 6.003, raceLaps: 51, smZones: 2, corners: 20, poleSide: "RIGHT", pitLossS: 19.5, longestStraightM: 2200, firstGrandPrix: 2016, primaryColor: "#00B5E2", secondaryColor: "#509E2F" },
  { name: "Marina Bay Street Circuit", aliases: ["Marina Bay", "Singapur", "Singapore"], countryCode: "SG", city: "Singapur", lengthKm: 4.94, raceLaps: 62, smZones: 5, corners: 19, poleSide: "RIGHT", pitLossS: 22.0, longestStraightM: 832, firstGrandPrix: 2008, primaryColor: "#EF3340", secondaryColor: "#F5F5F5" },
  { name: "Circuit of the Americas", aliases: ["COTA", "Austin", "USA", "Texas", "United States"], countryCode: "US", city: "Austin", lengthKm: 5.513, raceLaps: 56, smZones: 2, corners: 20, poleSide: "RIGHT", pitLossS: 21.5, longestStraightM: 1200, firstGrandPrix: 2012, primaryColor: "#BF0A30", secondaryColor: "#002868" },
  { name: "Autódromo Hermanos Rodríguez", aliases: ["Mexiko", "Mexico", "Mexico City", "Mexiko-Stadt", "Hermanos Rodriguez"], countryCode: "MX", city: "Mexiko-Stadt", lengthKm: 4.304, raceLaps: 71, smZones: 3, corners: 17, poleSide: "LEFT", pitLossS: 22.0, longestStraightM: 1200, firstGrandPrix: 1963, primaryColor: "#006847", secondaryColor: "#CE1126" },
  { name: "Autódromo José Carlos Pace", aliases: ["Interlagos", "Brasilien", "Brazil", "São Paulo", "Sao Paulo"], countryCode: "BR", city: "São Paulo", lengthKm: 4.309, raceLaps: 71, smZones: 2, corners: 15, poleSide: "RIGHT", pitLossS: 20.5, longestStraightM: 850, firstGrandPrix: 1973, primaryColor: "#009C3B", secondaryColor: "#FFDF00" },
  { name: "Las Vegas Strip Circuit", aliases: ["Las Vegas", "Vegas"], countryCode: "US", city: "Las Vegas", lengthKm: 6.201, raceLaps: 50, smZones: 3, corners: 17, poleSide: "RIGHT", pitLossS: 22.0, longestStraightM: 1192, firstGrandPrix: 2023, primaryColor: "#9B30FF", secondaryColor: "#FFD23F" },
  { name: "Lusail International Circuit", aliases: ["Lusail", "Katar", "Qatar", "Losail"], countryCode: "QA", city: "Lusail", lengthKm: 5.419, raceLaps: 57, smZones: 4, corners: 16, poleSide: "LEFT", pitLossS: 26.5, longestStraightM: 1068, firstGrandPrix: 2021, primaryColor: "#8A1538", secondaryColor: "#F5F5F5" },
  { name: "Yas Marina Circuit", aliases: ["Yas Marina", "Abu Dhabi", "Abu-Dhabi"], countryCode: "AE", city: "Abu Dhabi", lengthKm: 5.281, raceLaps: 58, smZones: 4, corners: 16, poleSide: "RIGHT", pitLossS: 23.0, longestStraightM: 1200, firstGrandPrix: 2009, primaryColor: "#00732F", secondaryColor: "#EF3340" },
  { name: "Madring", aliases: ["Madrid", "Circuito de Madring", "IFEMA Madrid", "Spanien Madrid"], countryCode: "ES", city: "Madrid", lengthKm: 5.416, raceLaps: 57, smZones: 2, corners: 22, poleSide: "LEFT", pitLossS: 25.0, longestStraightM: 589, firstGrandPrix: 2026, primaryColor: "#E4002B", secondaryColor: "#F1BF00" },
  // Reverse layouts of the F1 25 game: same length and laps, driven the other way round.
  { name: "Silverstone Circuit (Reverse)", aliases: ["Silverstone Reverse", "Silverstone Rückwärts"], countryCode: "GB", city: "Silverstone", lengthKm: 5.891, raceLaps: 52, smZones: 4, smEstimated: true, corners: 18, poleSide: null, pitLossS: null, longestStraightM: 760, firstGrandPrix: 1950, primaryColor: "#C8102E", secondaryColor: "#012169", reverse: true },
  { name: "Red Bull Ring (Reverse)", aliases: ["Red Bull Ring Reverse", "Spielberg Reverse", "Österreich Reverse", "Austria Reverse"], countryCode: "AT", city: "Spielberg", lengthKm: 4.318, raceLaps: 71, smZones: 4, smEstimated: true, corners: 10, poleSide: null, pitLossS: null, longestStraightM: 700, firstGrandPrix: 1970, primaryColor: "#B71C2C", secondaryColor: "#F5F5F5", reverse: true },
  { name: "Circuit Zandvoort (Reverse)", aliases: ["Zandvoort Reverse", "Niederlande Reverse", "Netherlands Reverse"], countryCode: "NL", city: "Zandvoort", lengthKm: 4.259, raceLaps: 72, smZones: 2, smEstimated: true, corners: 14, poleSide: null, pitLossS: null, longestStraightM: 800, firstGrandPrix: 1952, primaryColor: "#21468B", secondaryColor: "#FF6B00", reverse: true },
];

/** Laps of a 50 % race in the game (the game rounds up). */
export const halfDistanceLaps = (track: Pick<CatalogTrack, "raceLaps">) => Math.ceil(track.raceLaps / 2);

/** Full Grand Prix distance in km (laps × length), one decimal. */
export const raceDistanceKm = (track: Pick<CatalogTrack, "lengthKm" | "raceLaps">) => Math.round(track.lengthKm * track.raceLaps * 10) / 10;

/** Distance of the league race (50 %) in km, one decimal. */
export const halfDistanceKm = (track: Pick<CatalogTrack, "lengthKm" | "raceLaps">) => Math.round(track.lengthKm * halfDistanceLaps(track) * 10) / 10;

const km = (value: number) => value.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Text for the notes field, e.g. "Baku · 20 Kurven · 50 %: 26 Runden, 156,1 km (GP: 51 Runden) · F1 seit 2016". */
export function catalogNotes(track: CatalogTrack): string {
  return [
    track.city,
    `${track.corners} Kurven`,
    `50 %: ${halfDistanceLaps(track)} Runden, ${km(halfDistanceKm(track))} km (GP: ${track.raceLaps} Runden)`,
    `F1 seit ${track.firstGrandPrix}`,
    track.smEstimated ? "SM-Zonen geschätzt" : null,
    track.reverse ? "Gegen die Fahrtrichtung (F1 25)" : null,
  ].filter(Boolean).join(" · ");
}

/** Notes written by an earlier version of the package – replaced by the current text. */
const PACKAGE_NOTES = /(Renndistanz [\d.,]+ km|50 %: \d+ Runden, [\d.,]+ km \(GP: \d+ Runden\)) · F1 seit \d{4}/;

export const trackKey = (value: string) => value.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, " ").trim();

const DEFAULT_PRIMARY = "#3B82F6";
const DEFAULT_SECONDARY = "#22D3EE";

export type ExistingTrack = {
  id: number;
  name: string;
  countryCode: string;
  lengthKm: number | null;
  lapCount: number | null;
  smStraightModeZones: number | null;
  longestStraightM?: number | null;
  poleSide?: string | null;
  pitLaneLossSeconds?: number | null;
  notes: string | null;
  visual: { primaryColor: string; secondaryColor: string } | null;
};

export type TrackPlanItem =
  | { kind: "create"; catalog: CatalogTrack }
  | { kind: "update"; catalog: CatalogTrack; existing: ExistingTrack; rename: boolean; fill: string[] }
  | { kind: "ok"; catalog: CatalogTrack; existing: ExistingTrack };

/**
 * What the package would do: create missing circuits, give matched ones their
 * official name and fill empty fields. Values somebody already entered stay.
 */
export function planTrackCatalog(existing: ExistingTrack[], catalog: CatalogTrack[] = TRACK_CATALOG): TrackPlanItem[] {
  const used = new Set<number>();
  const takenNames = new Set(existing.map((track) => trackKey(track.name)));
  return catalog.map((entry) => {
    const keys = new Set([entry.name, ...entry.aliases].map(trackKey));
    const match = existing.find((track) => !used.has(track.id) && keys.has(trackKey(track.name)));
    if (!match) return { kind: "create", catalog: entry } as const;
    used.add(match.id);
    const fill: string[] = [];
    if (match.lengthKm == null) fill.push("Länge");
    // Empty, or still the full GP laps (first package version / typed from F1.com) → 50 % laps.
    if (match.lapCount == null || match.lapCount === entry.raceLaps) fill.push("Runden 50 %");
    if (match.smStraightModeZones == null && entry.smZones != null) fill.push("SM-Zonen");
    if (match.longestStraightM == null && entry.longestStraightM != null) fill.push("Längste Gerade");
    if (!match.poleSide && entry.poleSide) fill.push("Pole-Seite");
    if (match.pitLaneLossSeconds == null && entry.pitLossS != null) fill.push("Pitlane-Verlust");
    if (!match.notes?.trim() || (PACKAGE_NOTES.test(match.notes) && match.notes !== catalogNotes(entry))) fill.push("Infos");
    if (!match.visual || (match.visual.primaryColor.toUpperCase() === DEFAULT_PRIMARY && match.visual.secondaryColor.toUpperCase() === DEFAULT_SECONDARY)) fill.push("Farben");
    const rename = match.name !== entry.name && (trackKey(match.name) === trackKey(entry.name) || !takenNames.has(trackKey(entry.name)));
    if (!rename && !fill.length) return { kind: "ok", catalog: entry, existing: match } as const;
    return { kind: "update", catalog: entry, existing: match, rename, fill } as const;
  });
}
