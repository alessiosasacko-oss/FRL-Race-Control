/**
 * Turns the packets of one game session (as sent by the FRL Recorder) into a result:
 * classification, names, teams, times. Pure functions.
 */

import type { ScreenshotReading, ScreenshotRow } from "@/lib/championship/screenshot-format";
import {
  PacketError,
  readFinalClassification,
  readHeader,
  readLapData,
  readParticipants,
  readSession,
  readSessionHistory,
  SUPPORTED_FORMATS,
  type CarHistory,
  type Classification,
  type LapState,
  type Participant,
} from "./packets";

/** What the recorder uploads: the last packet of each kind, base64 encoded. */
export type RecorderBundle = {
  recorder: string;
  capturedAt: string;
  packets: {
    session?: string;
    participants?: string;
    lapData?: string;
    finalClassification?: string;
    history?: string[];
  };
};

export type RecordedStatus = "FINISHED" | "DNF" | "DSQ" | "NC" | "RETIRED" | "DNS";

export type RecordedCar = {
  position: number | null;
  status: RecordedStatus;
  name: string;
  raceNumber: number;
  teamId: number;
  team: string;
  ai: boolean;
  platform: string;
  telemetryPublic: boolean;
  laps: number;
  grid: number;
  pitStops: number;
  bestLapMs: number | null;
  /** Total race time including time penalties. */
  raceTimeMs: number | null;
  penaltySeconds: number;
  penalties: number;
  tyres: string[];
};

export type SessionGroup = "qualifying" | "sprintShootout" | "race" | "practice" | "other";

export type RecordedSession = {
  packetFormat: number;
  gameYear: number;
  gameVersion: string;
  sessionUid: string;
  sessionType: number;
  sessionLabel: string;
  group: SessionGroup;
  trackId: number;
  trackName: string;
  countryCode: string | null;
  totalLaps: number;
  /** classification = the game's final result, live = last positions (session left early). */
  source: "classification" | "live";
  recorderCar: string | null;
  /** Names that look hidden ("Player", same name twice …) – online names may be switched off. */
  hiddenNames: number;
  cars: RecordedCar[];
};

export class RecorderSessionError extends Error {}

const SESSION_LABELS: Record<number, string> = {
  1: "Training 1", 2: "Training 2", 3: "Training 3", 4: "Kurzes Training",
  5: "Qualifying 1", 6: "Qualifying 2", 7: "Qualifying 3", 8: "Kurzes Qualifying", 9: "One-Shot-Qualifying",
  10: "Sprint-Shootout 1", 11: "Sprint-Shootout 2", 12: "Sprint-Shootout 3", 13: "Kurzer Sprint-Shootout", 14: "One-Shot-Sprint-Shootout",
  15: "Rennen", 16: "Rennen 2", 17: "Rennen 3", 18: "Zeitfahren",
};

export function sessionGroup(sessionType: number): SessionGroup {
  if (sessionType >= 5 && sessionType <= 9) return "qualifying";
  if (sessionType >= 10 && sessionType <= 14) return "sprintShootout";
  if (sessionType >= 15 && sessionType <= 17) return "race";
  if (sessionType >= 1 && sessionType <= 4) return "practice";
  return "other";
}

/** Track id → name and country (ISO 3166-1 alpha-2) of the race weekend. */
const TRACKS: Record<number, [string, string]> = {
  0: ["Melbourne", "AU"], 2: ["Shanghai", "CN"], 3: ["Bahrain", "BH"], 4: ["Barcelona", "ES"], 5: ["Monaco", "MC"],
  6: ["Montreal", "CA"], 7: ["Silverstone", "GB"], 9: ["Hungaroring", "HU"], 10: ["Spa", "BE"], 11: ["Monza", "IT"],
  12: ["Singapur", "SG"], 13: ["Suzuka", "JP"], 14: ["Abu Dhabi", "AE"], 15: ["Austin", "US"], 16: ["São Paulo", "BR"],
  17: ["Spielberg", "AT"], 19: ["Mexiko-Stadt", "MX"], 20: ["Baku", "AZ"], 26: ["Zandvoort", "NL"], 27: ["Imola", "IT"],
  29: ["Jeddah", "SA"], 30: ["Miami", "US"], 31: ["Las Vegas", "US"], 32: ["Losail", "QA"],
  39: ["Silverstone (rückwärts)", "GB"], 40: ["Spielberg (rückwärts)", "AT"], 41: ["Zandvoort (rückwärts)", "NL"], 42: ["Madrid", "ES"],
};

export function trackInfo(trackId: number): { name: string; countryCode: string | null } {
  const track = TRACKS[trackId];
  return track ? { name: track[0], countryCode: track[1] } : { name: trackId >= 0 ? `Strecke ${trackId}` : "Unbekannte Strecke", countryCode: null };
}

const TEAMS: Record<number, string> = {
  0: "Mercedes", 1: "Ferrari", 2: "Red Bull Racing", 3: "Williams", 4: "Aston Martin", 5: "Alpine", 6: "Racing Bulls",
  7: "Haas", 8: "McLaren", 9: "Sauber",
  476: "Mercedes", 477: "Ferrari", 478: "Red Bull Racing", 479: "Williams", 480: "Aston Martin", 481: "Alpine",
  482: "Racing Bulls", 483: "Haas", 484: "McLaren", 485: "Audi", 486: "Cadillac",
};

export function teamName(teamId: number): string {
  return TEAMS[teamId] ?? "";
}

const PLATFORMS: Record<number, string> = { 1: "Steam", 3: "PlayStation", 4: "Xbox", 6: "EA" };
const TYRES: Record<number, string> = { 16: "S", 17: "M", 18: "H", 7: "I", 8: "W" };

function decode(value: string | undefined): Uint8Array | null {
  if (!value) return null;
  try {
    const bytes = Buffer.from(value, "base64");
    return bytes.byteLength ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : null;
  } catch {
    return null;
  }
}

function statusOf(resultStatus: number): RecordedStatus {
  switch (resultStatus) {
    case 4: return "DNF";
    case 5: return "DSQ";
    case 6: return "NC";
    case 7: return "RETIRED";
    case 0:
    case 1: return "DNS";
    default: return "FINISHED";
  }
}

const GENERIC_NAME = /^(player|spieler|driver|fahrer)\s*\d*$/i;

/**
 * Reads a recorder bundle. Throws RecorderSessionError with a code when it is not a
 * usable session (unknown format, no participants, no result).
 */
export function buildRecordedSession(bundle: RecorderBundle): RecordedSession {
  const packets = bundle?.packets ?? {};
  const participantsBuffer = decode(packets.participants);
  const sessionBuffer = decode(packets.session);
  if (!participantsBuffer) throw new RecorderSessionError("NO_PARTICIPANTS");
  try {
    const header = readHeader(participantsBuffer);
    if (!SUPPORTED_FORMATS.includes(header.packetFormat)) throw new RecorderSessionError("FORMAT_UNSUPPORTED");
    const { participants } = readParticipants(participantsBuffer);
    const session = sessionBuffer ? readSession(sessionBuffer) : { totalLaps: 0, sessionType: 0, trackId: -1, formula: 0 };
    const classificationBuffer = decode(packets.finalClassification);
    const lapBuffer = decode(packets.lapData);
    const histories = new Map<number, CarHistory>();
    for (const raw of packets.history ?? []) {
      const buffer = decode(raw);
      if (!buffer) continue;
      const history = readSessionHistory(buffer);
      if (readHeader(buffer).sessionUid === header.sessionUid) histories.set(history.carIndex, history);
    }
    const sameSession = (buffer: Uint8Array | null) => (buffer && readHeader(buffer).sessionUid === header.sessionUid ? buffer : null);
    const classification = sameSession(classificationBuffer);
    const lapData = sameSession(lapBuffer);
    if (!classification && !lapData) throw new RecorderSessionError("NO_RESULT");

    const group = sessionGroup(session.sessionType);
    const cars = classification
      ? fromClassification(readFinalClassification(classification), participants, histories)
      : fromLapData(readLapData(lapData!), participants, histories);
    if (!cars.length) throw new RecorderSessionError("NO_RESULT");

    // Race: gaps need the time including penalties; the order is the game's.
    const names = cars.map((car) => car.name.toLocaleLowerCase("de"));
    const hiddenNames = cars.filter((car, index) => !car.ai && (GENERIC_NAME.test(car.name) || names.indexOf(car.name.toLocaleLowerCase("de")) !== index)).length;
    const track = trackInfo(session.trackId);
    const player = participants[header.playerCarIndex];
    return {
      packetFormat: header.packetFormat,
      gameYear: header.gameYear,
      gameVersion: `${header.gameMajorVersion}.${String(header.gameMinorVersion).padStart(2, "0")}`,
      sessionUid: header.sessionUid,
      sessionType: session.sessionType,
      sessionLabel: SESSION_LABELS[session.sessionType] ?? "Unbekannte Session",
      group,
      trackId: session.trackId,
      trackName: track.name,
      countryCode: track.countryCode,
      totalLaps: session.totalLaps,
      source: classification ? "classification" : "live",
      recorderCar: player && header.playerCarIndex < participants.length ? player.name || null : null,
      hiddenNames,
      cars,
    };
  } catch (error: unknown) {
    if (error instanceof RecorderSessionError) throw error;
    if (error instanceof PacketError) throw new RecorderSessionError(error.message);
    throw new RecorderSessionError("INVALID");
  }
}

function carBase(participant: Participant | undefined, index: number) {
  return {
    name: participant?.name || `Auto ${index + 1}`,
    raceNumber: participant?.raceNumber ?? 0,
    teamId: participant?.teamId ?? 0,
    team: teamName(participant?.teamId ?? -1),
    ai: participant?.ai ?? false,
    platform: PLATFORMS[participant?.platform ?? 0] ?? "",
    telemetryPublic: participant?.telemetryPublic ?? false,
  };
}

function fromClassification(data: { numCars: number; cars: Classification[] }, participants: Participant[], histories: Map<number, CarHistory>): RecordedCar[] {
  return data.cars
    .filter((car) => car.position >= 1 && car.position <= data.cars.length)
    .sort((a, b) => a.position - b.position)
    .map((car) => {
      const status = statusOf(car.resultStatus);
      const bestLap = car.bestLapMs || histories.get(car.index)?.bestLapMs || 0;
      const raceTime = car.totalRaceTime > 0 ? Math.round(car.totalRaceTime * 1000) + car.penaltySeconds * 1000 : null;
      return {
        ...carBase(participants[car.index], car.index),
        position: status === "FINISHED" ? car.position : null,
        status,
        laps: car.laps,
        grid: car.grid,
        pitStops: car.pitStops,
        bestLapMs: bestLap > 0 ? bestLap : null,
        raceTimeMs: status === "FINISHED" ? raceTime : null,
        penaltySeconds: car.penaltySeconds,
        penalties: car.penalties,
        tyres: car.tyres.map((tyre) => TYRES[tyre] ?? "?"),
      };
    });
}

function fromLapData(states: LapState[], participants: Participant[], histories: Map<number, CarHistory>): RecordedCar[] {
  return states
    .filter((state) => state.position >= 1 && state.position <= states.length && state.resultStatus >= 2)
    .sort((a, b) => a.position - b.position)
    .map((state) => {
      // A car still "active" when the session ended counts as classified.
      const status = statusOf(state.resultStatus);
      const history = histories.get(state.index);
      return {
        ...carBase(participants[state.index], state.index),
        position: status === "FINISHED" ? state.position : null,
        status,
        laps: Math.max(0, state.currentLap - 1),
        grid: state.grid,
        pitStops: state.pitStops,
        bestLapMs: history?.bestLapMs || null,
        raceTimeMs: null,
        penaltySeconds: state.penaltySeconds,
        penalties: 0,
        tyres: [],
      };
    });
}

/** "1:23.456" / "45.678" – same as the Ergebnis-Center's timing format. */
function formatTiming(milliseconds: number): string {
  const totalSeconds = milliseconds / 1000;
  if (totalSeconds < 60) return totalSeconds.toFixed(3);
  const minutes = Math.floor(totalSeconds / 60);
  return `${minutes}:${(totalSeconds - minutes * 60).toFixed(3).padStart(6, "0")}`;
}

function raceTimeText(milliseconds: number): string {
  const hours = Math.floor(milliseconds / 3_600_000);
  const rest = formatTiming(milliseconds - hours * 3_600_000);
  if (!hours) return rest.includes(":") ? rest : `0:${rest.padStart(6, "0")}`;
  const [minutes, seconds] = rest.includes(":") ? rest.split(":") : ["0", rest];
  return `${hours}:${minutes.padStart(2, "0")}:${seconds.padStart(6, "0")}`;
}

function lapTimeText(milliseconds: number | null): string {
  if (!milliseconds) return "";
  const text = formatTiming(milliseconds);
  return text.includes(":") ? text : `0:${text.padStart(6, "0")}`;
}

/**
 * The recorded session as a "reading", so the Ergebnis-Center fills its draft exactly like
 * from screenshots (driver and team matching, guests, grid from qualifying …).
 */
export function recordedSessionReading(session: RecordedSession, kind: "qualifying" | "sprint" | "race"): ScreenshotReading {
  const winner = session.cars.find((car) => car.position === 1);
  const rows: ScreenshotRow[] = session.cars.map((car) => {
    const positionText = car.position !== null ? String(car.position) : car.status === "DSQ" ? "DSQ" : car.status === "DNS" ? "DNS" : "DNF";
    let time = "";
    let gap = "";
    if (kind === "qualifying") {
      time = lapTimeText(car.bestLapMs);
    } else if (car.position !== null) {
      time = car.raceTimeMs ? raceTimeText(car.raceTimeMs) : "";
      if (car.position !== 1 && winner) {
        const lapsDown = winner.laps - car.laps;
        if (lapsDown >= 1) gap = `+${lapsDown} ${lapsDown === 1 ? "Lap" : "Laps"}`;
        else if (car.raceTimeMs && winner.raceTimeMs && car.raceTimeMs >= winner.raceTimeMs) gap = `+${formatTiming(car.raceTimeMs - winner.raceTimeMs)}`;
      }
    }
    return {
      position: positionText,
      driver: car.name,
      team: car.team,
      time,
      gap,
      bestLap: kind === "qualifying" ? "" : lapTimeText(car.bestLapMs),
      q1: "",
      q2: "",
      q3: "",
      uncertain: false,
    };
  });
  return { kind, rows };
}
