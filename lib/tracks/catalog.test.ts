import assert from "node:assert/strict";
import test from "node:test";
import { catalogNotes, planTrackCatalog, raceDistanceKm, TRACK_CATALOG, trackKey } from "./catalog";

test("catalog is complete and consistent", () => {
  assert.equal(TRACK_CATALOG.length, 27);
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
  assert.equal(catalogNotes(TRACK_CATALOG.find((track) => track.name === "Baku City Circuit")!), "Baku · 20 Kurven · Renndistanz 306,2 km · F1 seit 2016");
});

test("plan: create missing, rename and fill matched, keep entered values", () => {
  const plan = planTrackCatalog([
    { id: 1, name: "Baku", countryCode: "AZ", lengthKm: null, lapCount: 51, notes: null, visual: { primaryColor: "#3B82F6", secondaryColor: "#22D3EE" } },
    { id: 2, name: "Circuit de Monaco", countryCode: "MC", lengthKm: 3.337, lapCount: 78, notes: "eigene Notiz", visual: { primaryColor: "#123456", secondaryColor: "#654321" } },
  ]);
  const baku = plan.find((item) => item.catalog.name === "Baku City Circuit")!;
  assert.equal(baku.kind, "update");
  if (baku.kind === "update") {
    assert.equal(baku.rename, true);
    assert.deepEqual(baku.fill, ["Länge", "Infos", "Farben"]);
  }
  assert.equal(plan.find((item) => item.catalog.name === "Circuit de Monaco")!.kind, "ok");
  assert.equal(plan.filter((item) => item.kind === "create").length, 25);
});
