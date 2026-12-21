import assert from "node:assert/strict";
import { test } from "node:test";
import { classificationPacket, historyPacket, lapDataPacket, participantsPacket, sessionPacket, type FixtureCar } from "./fixtures";
import { readHeader } from "./packets";
import { buildRecordedSession, recordedSessionReading, RecorderSessionError, type RecorderBundle } from "./session";

const UID = BigInt("1234567890123456789");
const CARS: FixtureCar[] = [
  { name: "RFO_Heinzi", teamId: 479, raceNumber: 23, position: 2, laps: 28, grid: 1, bestLapMs: 83_722, totalRaceTime: 2512.345, penaltySeconds: 5 },
  { name: "Tiex Masi", teamId: 485, raceNumber: 7, position: 1, laps: 28, grid: 3, bestLapMs: 83_742, totalRaceTime: 2514.1 },
  { name: "Lenny0", teamId: 486, raceNumber: 44, position: 3, laps: 27, grid: 2, bestLapMs: 84_001, totalRaceTime: 2530 },
  { name: "Player", teamId: 3, raceNumber: 9, position: 4, laps: 12, grid: 4, bestLapMs: 85_500, totalRaceTime: 1100, resultStatus: 4 },
];

const b64 = (buffer: Buffer) => buffer.toString("base64");

function bundle(format: 2025 | 2026, sessionType: number, withClassification = true): RecorderBundle {
  return {
    recorder: "frl-recorder/test",
    capturedAt: "2026-12-21T20:00:00Z",
    packets: {
      session: b64(sessionPacket(format, UID, { sessionType, trackId: 14, totalLaps: 28 })),
      participants: b64(participantsPacket(format, UID, CARS)),
      lapData: b64(lapDataPacket(format, UID, CARS)),
      finalClassification: withClassification ? b64(classificationPacket(format, UID, CARS)) : undefined,
      history: [b64(historyPacket(format, UID, 0, [90_000, 83_722, 84_100], 2))],
    },
  };
}

test("header: format, packet id and 64-bit session id", () => {
  const header = readHeader(participantsPacket(2026, UID, CARS));
  assert.equal(header.packetFormat, 2026);
  assert.equal(header.packetId, 4);
  assert.equal(header.sessionUid, UID.toString());
});

for (const format of [2025, 2026] as const) {
  test(`race result from the final classification (format ${format})`, () => {
    const session = buildRecordedSession(bundle(format, 15));
    assert.equal(session.group, "race");
    assert.equal(session.trackName, "Abu Dhabi");
    assert.equal(session.countryCode, "AE");
    assert.equal(session.source, "classification");
    assert.deepEqual(session.cars.map((car) => [car.position, car.name, car.status]), [
      [1, "Tiex Masi", "FINISHED"], [2, "RFO_Heinzi", "FINISHED"], [3, "Lenny0", "FINISHED"], [null, "Player", "DNF"],
    ]);
    // Time penalties are part of the race time.
    assert.equal(session.cars[1].raceTimeMs, 2_517_345);
    assert.equal(session.cars[0].team, format === 2026 ? "Audi" : "Sauber");
    assert.equal(session.hiddenNames, 1);
    const reading = recordedSessionReading(session, "race");
    assert.deepEqual(reading.rows.map((row) => [row.position, row.driver, row.time, row.gap]), [
      ["1", "Tiex Masi", "41:54.100", ""],
      ["2", "RFO_Heinzi", "41:57.345", "+3.245"],
      ["3", "Lenny0", "42:10.000", "+1 Lap"],
      ["DNF", "Player", "", ""],
    ]);
    assert.equal(reading.rows[0].bestLap, "1:23.742");
  });
}

test("qualifying: best lap as time", () => {
  const session = buildRecordedSession(bundle(2026, 9));
  assert.equal(session.group, "qualifying");
  assert.equal(session.sessionLabel, "One-Shot-Qualifying");
  const reading = recordedSessionReading(session, "qualifying");
  assert.deepEqual(reading.rows.slice(0, 2).map((row) => [row.position, row.time]), [["1", "1:23.742"], ["2", "1:23.722"]]);
});

test("session left before the end: positions from lap data, best laps from the history", () => {
  const session = buildRecordedSession(bundle(2025, 8, false));
  assert.equal(session.source, "live");
  assert.equal(session.cars[0].name, "Tiex Masi");
  assert.equal(session.cars.find((car) => car.name === "RFO_Heinzi")?.bestLapMs, 83_722);
});

test("unusable uploads give a clear code", () => {
  assert.throws(() => buildRecordedSession({ recorder: "x", capturedAt: "", packets: {} }), (error) => error instanceof RecorderSessionError && error.message === "NO_PARTICIPANTS");
  const wrong = participantsPacket(2025, UID, CARS);
  wrong.writeUInt16LE(2023, 0);
  assert.throws(() => buildRecordedSession({ recorder: "x", capturedAt: "", packets: { participants: b64(wrong) } }), (error) => error instanceof RecorderSessionError && error.message === "FORMAT_UNSUPPORTED");
  const short = { recorder: "x", capturedAt: "", packets: { participants: b64(participantsPacket(2025, UID, CARS).subarray(0, 900)) } };
  assert.throws(() => buildRecordedSession(short), (error) => error instanceof RecorderSessionError && error.message === "PACKET_SIZE");
});
