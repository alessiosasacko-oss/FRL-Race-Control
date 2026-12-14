import assert from "node:assert/strict";
import { test } from "node:test";
import { computeCareerWrapped, type CareerRace } from "./career";

const race = (round: number, position: number | null, extra: Partial<CareerRace> = {}): CareerRace => ({ round, raceName: `R${round}`, countryCode: null, position, status: position === null ? "DNF" : "FIN", pole: false, fastestLap: false, points: position === 1 ? 25 : 10, ...extra });

test("Karriere über mehrere Saisons", () => {
  const career = computeCareerWrapped("Max", [
    { season: "Saison 2", sortOrder: 2, league: "F1", team: "McLaren", standing: { position: 3, of: 20 }, races: [race(1, 2), race(2, 1, { pole: true })] },
    { season: "Saison 1", sortOrder: 1, league: "F2", team: "Haas", standing: { position: 1, of: 18 }, races: [race(1, 4), race(2, null)] },
  ]);
  assert.ok(career);
  assert.equal(career.seasonCount, 2);
  assert.equal(career.firstSeason, "Saison 1");
  assert.equal(career.races, 4);
  assert.equal(career.wins, 1);
  assert.equal(career.podiums, 2);
  assert.equal(career.dnfs, 1);
  assert.deepEqual(career.titles, [{ season: "Saison 1", league: "F2" }]);
  assert.equal(career.bestSeason?.league, "F2");
  assert.equal(career.firstWin?.season, "Saison 2");
  assert.deepEqual(career.teams, ["Haas", "McLaren"]);
  assert.equal(career.persona.title, "Der Champion");
});
