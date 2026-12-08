import assert from "node:assert/strict";
import test from "node:test";
import { isCarChannelName, matchCarTeams, pickCarImages, type CarTeam } from "./car-images-parse";

const teams: CarTeam[] = [
  { id: 1, name: "Red Bull Racing", shortName: "RBR", discordRoleId: "111" },
  { id: 2, name: "Racing Bulls", shortName: "VCARB", discordRoleId: null },
  { id: 3, name: "Ferrari", shortName: "FER", discordRoleId: null },
  { id: 4, name: "Aston Martin", shortName: "AM", discordRoleId: null },
  { id: 5, name: "Red Bull", shortName: "RB", discordRoleId: null },
];
const img = (id: string, filename = "car.png") => ({ id, filename, url: `https://cdn/${id}`, content_type: "image/png", size: 10 });

test("channel names", () => {
  assert.ok(isCarChannelName("team-autos"));
  assert.ok(isCarChannelName("autobilder"));
  assert.ok(isCarChannelName("liveries"));
  assert.ok(!isCarChannelName("automatisierung"));
  assert.ok(!isCarChannelName("f2-fahrernummer"));
});

test("team names as whole words, longer name wins, short names need 3 letters", () => {
  assert.deepEqual(matchCarTeams("Das neue Auto von Red Bull Racing!", teams).map((t) => t.id), [1]);
  assert.deepEqual(matchCarTeams("racing bulls 2027", teams).map((t) => t.id), [2]);
  assert.deepEqual(matchCarTeams("Fertig am Freitag", teams).map((t) => t.id), []);
  assert.deepEqual(matchCarTeams("<@&111> neu", teams).map((t) => t.id), [1]);
  assert.deepEqual(matchCarTeams("FER", teams).map((t) => t.id), [3]);
});

test("newest picture per team, file names when the text names several teams", () => {
  const { picks, issues } = pickCarImages([
    { id: "m3", content: "Ferrari und Aston Martin", attachments: [img("a3", "ferrari.png"), img("a4", "aston_martin.webp")] },
    { id: "m2", content: "Ferrari neu", attachments: [img("a2")] },
    { id: "m1", content: "Hallo", attachments: [img("a1")] },
    { id: "m0", content: "Ferrari ohne Bild" },
  ], teams);
  assert.deepEqual(picks.map((p) => [p.organizationId, p.sourceId]), [[3, "a3"], [4, "a4"]]);
  assert.equal(issues.length, 1);
});
