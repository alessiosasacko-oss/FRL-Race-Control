import assert from "node:assert/strict";
import test from "node:test";
import { catalogNotes, halfDistanceLaps, planTrackCatalog, raceDistanceKm, TRACK_CATALOG, trackKey } from "./catalog";

test("catalog is complete and consistent", () => {
  assert.equal(TRACK_CATALOG.length, 28);
  const names = new Set(TRACK_CATALOG.map((track) => trackKey(track.name)));
  assert.equal(names.size, TRACK_CATALOG.length);
  for (const track of TRACK_CATALOG) {
    assert.match(track.countryCode, /^[A-Z]{2}$/);
    assert.match(track.primaryColor, /^#[0-9A-F]{6}$/i);
    assert.match(track.secondaryColor, /^#[0-9A-F]{6}$/i);
    assert.ok(track.lengthKm > 3 && track.lengthKm < 7.1, track.name);
    // F1 race distance is about 305 km (Monaco 260).
    assert.ok(raceDistanceKm(track) > 255 && raceDistanceKm(track) < 312, `${track.name} ${raceDistanceKm(track)}`);
  }
  // Aliases never point at two circuits.
  const seen = new Map<string, string>();
  for (const track of TRACK_CATALOG) for (const alias of [track.name, ...track.aliases]) {
    const key = trackKey(alias);
    assert.ok(!seen.has(key) || seen.get(key) === track.name, `${alias}: ${seen.get(key)} / ${track.name}`);
    seen.set(key, track.name);
  }
  const baku = TRACK_CATALOG.find((track) => track.name === "Baku City Circuit")!;
  assert.equal(halfDistanceLaps(baku), 26);
  assert.equal(catalogNotes(baku), "Baku · 20 Kurven · 50 %: 26 Runden, 156,1 km (GP: 51 Runden) · F1 seit 2016");
  // 50 % in the game rounds up: Spa 44 → 22, Monza 53 → 27, Monaco 78 → 39.
  const half = (name: string) => halfDistanceLaps(TRACK_CATALOG.find((track) => track.name === name)!);
  assert.deepEqual([half("Circuit de Spa-Francorchamps"), half("Autodromo Nazionale Monza"), half("Circuit de Monaco")], [22, 27, 39]);
  // Straight Mode zones 2026: Monaco none, Australia/Spa/Singapore five.
  const sm = (name: string) => TRACK_CATALOG.find((track) => track.name === name)!.smZones;
  assert.deepEqual([sm("Circuit de Monaco"), sm("Albert Park Circuit"), sm("Circuit de Spa-Francorchamps"), sm("Marina Bay Street Circuit"), sm("Madring")], [0, 5, 5, 5, 2]);
});

test("plan: create missing, rename and fill matched, keep entered values", () => {
  const plan = planTrackCatalog([
    { id: 1, name: "Baku", countryCode: "AZ", lengthKm: null, lapCount: 51, smStraightModeZones: null, notes: "Baku · 20 Kurven · Renndistanz 306,2 km · F1 seit 2016", visual: { primaryColor: "#3B82F6", secondaryColor: "#22D3EE" } },
    { id: 2, name: "Circuit de Monaco", countryCode: "MC", lengthKm: 3.337, lapCount: 39, smStraightModeZones: 0, longestStraightM: 300, poleSide: "RIGHT", pitLaneLossSeconds: 19, notes: "eigene Notiz", visual: { primaryColor: "#123456", secondaryColor: "#654321" } },
  ]);
  const baku = plan.find((item) => item.catalog.name === "Baku City Circuit")!;
  assert.equal(baku.kind, "update");
  if (baku.kind === "update") {
    assert.equal(baku.rename, true);
    assert.deepEqual(baku.fill, ["Länge", "Runden 50 %", "SM-Zonen", "Längste Gerade", "Pole-Seite", "Pitlane-Verlust", "Infos", "Farben"]);
  }
  assert.equal(plan.find((item) => item.catalog.name === "Circuit de Monaco")!.kind, "ok");
  assert.equal(plan.filter((item) => item.kind === "create").length, 26);
});

test("details: every circuit has pole side, pit loss and straight except the documented gaps", () => {
  for (const track of TRACK_CATALOG) {
    if (track.reverse) {
      assert.equal(track.poleSide, null);
      assert.equal(track.smEstimated, true);
      continue;
    }
    assert.ok(track.poleSide === "LEFT" || track.poleSide === "RIGHT", track.name);
    assert.ok(track.pitLossS! >= 15 && track.pitLossS! <= 30, track.name);
    if (track.name !== "Autodromo Internazionale Enzo e Dino Ferrari") assert.ok(track.longestStraightM! >= 300 && track.longestStraightM! <= 2300, track.name);
  }
  const baku = TRACK_CATALOG.find((track) => track.name === "Baku City Circuit")!;
  assert.deepEqual([baku.poleSide, baku.pitLossS, baku.longestStraightM], ["RIGHT", 19.5, 2200]);
  const jeddah = TRACK_CATALOG.find((track) => track.name === "Jeddah Corniche Circuit")!;
  assert.ok(catalogNotes(jeddah).includes("SM-Zonen geschätzt"));
  // Notes from the previous package version are refreshed.
  const plan = planTrackCatalog([{ id: 9, name: "Baku City Circuit", countryCode: "AZ", lengthKm: 6.003, lapCount: 26, smStraightModeZones: 2, longestStraightM: 2200, poleSide: "RIGHT", pitLaneLossSeconds: 19.5, notes: "Baku · 20 Kurven · 50 %: 26 Runden, 156,1 km (GP: 51 Runden) · F1 seit 2016", visual: { primaryColor: "#00B5E2", secondaryColor: "#509E2F" } }]);
  assert.equal(plan.find((item) => item.catalog.name === "Baku City Circuit")!.kind, "ok");
});
