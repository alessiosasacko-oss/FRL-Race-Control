/**
 * Builds game packets for tests (and the recorder's simulator): the same byte layout the
 * game sends, formats 2025 and 2026.
 */

export type FixtureCar = {
  name: string;
  teamId: number;
  raceNumber: number;
  position: number;
  laps: number;
  grid: number;
  pitStops?: number;
  /** 3 finished, 4 DNF, 5 DSQ, 7 retired */
  resultStatus?: number;
  bestLapMs: number;
  totalRaceTime: number;
  penaltySeconds?: number;
  ai?: boolean;
  platform?: number;
};

type Format = 2025 | 2026;

const SIZES: Record<Format, { participants: number; participant: number; classification: number; session: number; lapData: number; cars: number }> = {
  2025: { participants: 1284, participant: 57, classification: 1042, session: 753, lapData: 1285, cars: 22 },
  2026: { participants: 1470, participant: 60, classification: 1134, session: 926, lapData: 1399, cars: 24 },
};

function header(buffer: Buffer, format: Format, packetId: number, sessionUid: bigint, playerCar = 0) {
  buffer.writeUInt16LE(format, 0);
  buffer.writeUInt8(25, 2);
  buffer.writeUInt8(1, 3);
  buffer.writeUInt8(18, 4);
  buffer.writeUInt8(1, 5);
  buffer.writeUInt8(packetId, 6);
  buffer.writeBigUInt64LE(sessionUid, 7);
  buffer.writeFloatLE(3600, 15);
  buffer.writeUInt8(playerCar, 27);
  buffer.writeUInt8(255, 28);
}

export function sessionPacket(format: Format, sessionUid: bigint, input: { sessionType: number; trackId: number; totalLaps: number }): Buffer {
  const buffer = Buffer.alloc(SIZES[format].session);
  header(buffer, format, 1, sessionUid);
  buffer.writeUInt8(input.totalLaps, 29 + 3);
  buffer.writeUInt8(input.sessionType, 29 + 6);
  buffer.writeInt8(input.trackId, 29 + 7);
  return buffer;
}

export function participantsPacket(format: Format, sessionUid: bigint, cars: readonly FixtureCar[]): Buffer {
  const size = SIZES[format];
  const buffer = Buffer.alloc(size.participants);
  header(buffer, format, 4, sessionUid);
  buffer.writeUInt8(cars.length, 29);
  cars.forEach((car, index) => {
    const base = 30 + index * size.participant;
    const wide = format === 2026;
    buffer.writeUInt8(car.ai ? 1 : 0, base);
    if (wide) buffer.writeUInt16LE(car.teamId, base + 5);
    // 2025 has no '26 teams: Mercedes '26 (476) … become 0 …
    else buffer.writeUInt8(car.teamId >= 476 ? car.teamId - 476 : car.teamId, base + 3);
    buffer.writeUInt8(car.raceNumber, base + (wide ? 8 : 5));
    buffer.write(car.name, base + (wide ? 10 : 7), 31, "utf8");
    buffer.writeUInt8(1, base + (wide ? 42 : 39));
    buffer.writeUInt8(1, base + (wide ? 43 : 40));
    buffer.writeUInt8(car.platform ?? 3, base + (wide ? 46 : 43));
  });
  return buffer;
}

export function classificationPacket(format: Format, sessionUid: bigint, cars: readonly FixtureCar[]): Buffer {
  const buffer = Buffer.alloc(SIZES[format].classification);
  header(buffer, format, 8, sessionUid);
  buffer.writeUInt8(cars.length, 29);
  cars.forEach((car, index) => {
    const base = 30 + index * 46;
    buffer.writeUInt8(car.position, base);
    buffer.writeUInt8(car.laps, base + 1);
    buffer.writeUInt8(car.grid, base + 2);
    buffer.writeUInt8(car.pitStops ?? 1, base + 4);
    buffer.writeUInt8(car.resultStatus ?? 3, base + 5);
    buffer.writeUInt8(2, base + 6);
    buffer.writeUInt32LE(car.bestLapMs, base + 7);
    buffer.writeDoubleLE(car.totalRaceTime, base + 11);
    buffer.writeUInt8(car.penaltySeconds ?? 0, base + 19);
    buffer.writeUInt8(car.penaltySeconds ? 1 : 0, base + 20);
    buffer.writeUInt8(2, base + 21);
    buffer.writeUInt8(17, base + 30);
    buffer.writeUInt8(18, base + 31);
  });
  return buffer;
}

export function lapDataPacket(format: Format, sessionUid: bigint, cars: readonly FixtureCar[]): Buffer {
  const buffer = Buffer.alloc(SIZES[format].lapData);
  header(buffer, format, 2, sessionUid);
  cars.forEach((car, index) => {
    const base = 29 + index * 57;
    buffer.writeUInt8(car.position, base + 32);
    buffer.writeUInt8(car.laps + 1, base + 33);
    buffer.writeUInt8(car.grid, base + 43);
    buffer.writeUInt8(car.resultStatus ?? 2, base + 45);
  });
  return buffer;
}

export function historyPacket(format: Format, sessionUid: bigint, carIndex: number, laps: readonly number[], bestLap: number): Buffer {
  const buffer = Buffer.alloc(1460);
  header(buffer, format, 11, sessionUid);
  buffer.writeUInt8(carIndex, 29);
  buffer.writeUInt8(laps.length, 30);
  buffer.writeUInt8(bestLap, 32);
  laps.forEach((lap, index) => {
    buffer.writeUInt32LE(lap, 36 + index * 14);
    buffer.writeUInt8(0x0f, 36 + index * 14 + 13);
  });
  return buffer;
}
