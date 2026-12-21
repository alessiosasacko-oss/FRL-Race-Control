/**
 * Reads the F1 25 game's UDP packets that the FRL Recorder forwards (UDP format 2025 and the
 * 2026 Season Pack's format 2026). Only what a result needs: session, participants, lap data,
 * final classification and session history. All values are little endian, the structs packed.
 * Pure functions – the recorder forwards the raw packets, so new game formats only need a
 * change here, not a new recorder.
 */

export const HEADER_SIZE = 29;

export const PacketId = {
  Session: 1,
  LapData: 2,
  Event: 3,
  Participants: 4,
  FinalClassification: 8,
  SessionHistory: 11,
} as const;

type FormatLayout = {
  maxCars: number;
  participantSize: number;
  /** Byte offsets inside one participant entry. */
  participant: { ai: number; teamId: number; teamIdBytes: 1 | 2; raceNumber: number; nationality: number; name: number; yourTelemetry: number; showOnlineNames: number; platform: number };
  sizes: Partial<Record<number, number>>;
};

const LAP_DATA_SIZE = 57;
const CLASSIFICATION_SIZE = 46;

const LAYOUTS: Record<number, FormatLayout> = {
  2025: {
    maxCars: 22,
    participantSize: 57,
    participant: { ai: 0, teamId: 3, teamIdBytes: 1, raceNumber: 5, nationality: 6, name: 7, yourTelemetry: 39, showOnlineNames: 40, platform: 43 },
    sizes: { 1: 753, 2: 1285, 3: 45, 4: 1284, 8: 1042, 11: 1460 },
  },
  // 2026 Season Pack: 24 cars, 16-bit driver / network / team ids.
  2026: {
    maxCars: 24,
    participantSize: 60,
    participant: { ai: 0, teamId: 5, teamIdBytes: 2, raceNumber: 8, nationality: 9, name: 10, yourTelemetry: 42, showOnlineNames: 43, platform: 46 },
    sizes: { 1: 926, 2: 1399, 3: 45, 4: 1470, 8: 1134, 11: 1460 },
  },
};

export const SUPPORTED_FORMATS = Object.keys(LAYOUTS).map(Number);

export type PacketHeader = {
  packetFormat: number;
  gameYear: number;
  gameMajorVersion: number;
  gameMinorVersion: number;
  packetId: number;
  /** u64 as decimal text (too large for a JS number). */
  sessionUid: string;
  sessionTime: number;
  playerCarIndex: number;
};

export class PacketError extends Error {}

function view(buffer: Uint8Array): DataView {
  return new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
}

export function readHeader(buffer: Uint8Array): PacketHeader {
  if (buffer.byteLength < HEADER_SIZE) throw new PacketError("PACKET_TOO_SHORT");
  const data = view(buffer);
  return {
    packetFormat: data.getUint16(0, true),
    gameYear: data.getUint8(2),
    gameMajorVersion: data.getUint8(3),
    gameMinorVersion: data.getUint8(4),
    packetId: data.getUint8(6),
    sessionUid: data.getBigUint64(7, true).toString(),
    sessionTime: data.getFloat32(15, true),
    playerCarIndex: data.getUint8(27),
  };
}

function layoutFor(header: PacketHeader, buffer: Uint8Array): FormatLayout {
  const layout = LAYOUTS[header.packetFormat];
  if (!layout) throw new PacketError("FORMAT_UNSUPPORTED");
  const expected = layout.sizes[header.packetId];
  // Session packets differ between formats, only their first fields are read.
  if (expected !== undefined && buffer.byteLength !== expected) throw new PacketError("PACKET_SIZE");
  return layout;
}

export type SessionInfo = { totalLaps: number; sessionType: number; trackId: number; formula: number };

/** First fields of the session packet – identical in 2025 and 2026. */
export function readSession(buffer: Uint8Array): SessionInfo {
  const header = readHeader(buffer);
  if (header.packetId !== PacketId.Session) throw new PacketError("PACKET_ID");
  layoutFor(header, buffer);
  if (buffer.byteLength < HEADER_SIZE + 9) throw new PacketError("PACKET_TOO_SHORT");
  const data = view(buffer);
  return {
    totalLaps: data.getUint8(HEADER_SIZE + 3),
    sessionType: data.getUint8(HEADER_SIZE + 6),
    trackId: data.getInt8(HEADER_SIZE + 7),
    formula: data.getUint8(HEADER_SIZE + 8),
  };
}

export type Participant = {
  index: number;
  ai: boolean;
  teamId: number;
  raceNumber: number;
  nationality: number;
  name: string;
  telemetryPublic: boolean;
  showOnlineNames: boolean;
  platform: number;
};

const decoder = new TextDecoder("utf-8", { fatal: false });

function cString(buffer: Uint8Array, offset: number, length: number): string {
  const bytes = buffer.subarray(offset, offset + length);
  const end = bytes.indexOf(0);
  return decoder.decode(end < 0 ? bytes : bytes.subarray(0, end)).replace(/\p{Cc}/gu, "").trim();
}

export function readParticipants(buffer: Uint8Array): { numActiveCars: number; participants: Participant[] } {
  const header = readHeader(buffer);
  if (header.packetId !== PacketId.Participants) throw new PacketError("PACKET_ID");
  const layout = layoutFor(header, buffer);
  const data = view(buffer);
  const numActiveCars = Math.min(data.getUint8(HEADER_SIZE), layout.maxCars);
  const offsets = layout.participant;
  const participants: Participant[] = [];
  for (let index = 0; index < layout.maxCars; index += 1) {
    const base = HEADER_SIZE + 1 + index * layout.participantSize;
    participants.push({
      index,
      ai: data.getUint8(base + offsets.ai) === 1,
      teamId: offsets.teamIdBytes === 2 ? data.getUint16(base + offsets.teamId, true) : data.getUint8(base + offsets.teamId),
      raceNumber: data.getUint8(base + offsets.raceNumber),
      nationality: data.getUint8(base + offsets.nationality),
      name: cString(buffer, base + offsets.name, 32),
      telemetryPublic: data.getUint8(base + offsets.yourTelemetry) === 1,
      showOnlineNames: data.getUint8(base + offsets.showOnlineNames) === 1,
      platform: data.getUint8(base + offsets.platform),
    });
  }
  return { numActiveCars, participants };
}

export type Classification = {
  index: number;
  position: number;
  laps: number;
  grid: number;
  points: number;
  pitStops: number;
  /** 0 invalid, 1 inactive, 2 active, 3 finished, 4 DNF, 5 DSQ, 6 not classified, 7 retired */
  resultStatus: number;
  resultReason: number;
  bestLapMs: number;
  /** Seconds, without penalties. */
  totalRaceTime: number;
  penaltySeconds: number;
  penalties: number;
  /** Visual compound of each stint (16 soft, 17 medium, 18 hard, 7 inter, 8 wet). */
  tyres: number[];
};

export function readFinalClassification(buffer: Uint8Array): { numCars: number; cars: Classification[] } {
  const header = readHeader(buffer);
  if (header.packetId !== PacketId.FinalClassification) throw new PacketError("PACKET_ID");
  const layout = layoutFor(header, buffer);
  const data = view(buffer);
  const numCars = Math.min(data.getUint8(HEADER_SIZE), layout.maxCars);
  const cars: Classification[] = [];
  for (let index = 0; index < layout.maxCars; index += 1) {
    const base = HEADER_SIZE + 1 + index * CLASSIFICATION_SIZE;
    const stints = Math.min(data.getUint8(base + 21), 8);
    cars.push({
      index,
      position: data.getUint8(base),
      laps: data.getUint8(base + 1),
      grid: data.getUint8(base + 2),
      points: data.getUint8(base + 3),
      pitStops: data.getUint8(base + 4),
      resultStatus: data.getUint8(base + 5),
      resultReason: data.getUint8(base + 6),
      bestLapMs: data.getUint32(base + 7, true),
      totalRaceTime: data.getFloat64(base + 11, true),
      penaltySeconds: data.getUint8(base + 19),
      penalties: data.getUint8(base + 20),
      tyres: Array.from({ length: stints }, (_, stint) => data.getUint8(base + 30 + stint)),
    });
  }
  return { numCars, cars };
}

export type LapState = { index: number; position: number; currentLap: number; pitStops: number; penaltySeconds: number; grid: number; resultStatus: number };

/** Live positions – used when a session ended without a final classification. */
export function readLapData(buffer: Uint8Array): LapState[] {
  const header = readHeader(buffer);
  if (header.packetId !== PacketId.LapData) throw new PacketError("PACKET_ID");
  const layout = layoutFor(header, buffer);
  const data = view(buffer);
  return Array.from({ length: layout.maxCars }, (_, index) => {
    const base = HEADER_SIZE + index * LAP_DATA_SIZE;
    return {
      index,
      position: data.getUint8(base + 32),
      currentLap: data.getUint8(base + 33),
      pitStops: data.getUint8(base + 35),
      penaltySeconds: data.getUint8(base + 38),
      grid: data.getUint8(base + 43),
      resultStatus: data.getUint8(base + 45),
    };
  });
}

export type CarHistory = { carIndex: number; numLaps: number; bestLapNumber: number; bestLapMs: number; laps: number[] };

/** Lap times of one car (the game sends one packet per car in turn). */
export function readSessionHistory(buffer: Uint8Array): CarHistory {
  const header = readHeader(buffer);
  if (header.packetId !== PacketId.SessionHistory) throw new PacketError("PACKET_ID");
  layoutFor(header, buffer);
  const data = view(buffer);
  const carIndex = data.getUint8(HEADER_SIZE);
  const numLaps = Math.min(data.getUint8(HEADER_SIZE + 1), 100);
  const bestLapNumber = data.getUint8(HEADER_SIZE + 3);
  const laps = Array.from({ length: numLaps }, (_, lap) => data.getUint32(HEADER_SIZE + 7 + lap * 14, true));
  const validFlags = Array.from({ length: numLaps }, (_, lap) => data.getUint8(HEADER_SIZE + 7 + lap * 14 + 13));
  const best = bestLapNumber >= 1 && bestLapNumber <= numLaps ? laps[bestLapNumber - 1] : 0;
  // A deleted (invalid) lap is not a best lap.
  const bestLapMs = best && (validFlags[bestLapNumber - 1] & 0x01) ? best : 0;
  return { carIndex, numLaps, bestLapNumber, bestLapMs, laps };
}

/** Four-letter event code ("SEND" = session ended, "PENA", "FTLP" …). */
export function readEventCode(buffer: Uint8Array): string {
  const header = readHeader(buffer);
  if (header.packetId !== PacketId.Event) throw new PacketError("PACKET_ID");
  if (buffer.byteLength < HEADER_SIZE + 4) throw new PacketError("PACKET_TOO_SHORT");
  return String.fromCharCode(...buffer.subarray(HEADER_SIZE, HEADER_SIZE + 4));
}
