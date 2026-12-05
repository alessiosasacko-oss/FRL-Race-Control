import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeRoster, parseRosterMessage, rosterChannelLeague, rosterNameKey } from "./driver-roster-parse";

const message = [
  "__**FAHRERNUMMERN F2**__",
  "",
  "2 - <@111111111111111111> 🇳🇱 Vito_MV3",
  "8 - <@222222222222222222> 🇨🇿 Garrovin",
  "9 - ",
  "15 - <@333333333333333333> 🇨🇭 tomshovav",
  "34 - <@444444444444444444> 🇩🇪 Levicanarios*1*",
  "*35 - <@555555555555555555> 🇩🇪 Txrben07*",
  "36 - <@!666666666666666666> 🇮🇹 lucars2000",
  "40 -",
  "41 - <@777777777777777777> 🏴󠁧󠁢󠁥󠁮󠁧󠁿 BritDriver",
  "42 - <@888888888888888888> NoFlagName",
].join("\n");

test("reads number, Discord id, nationality and EA name", () => {
  const entries = parseRosterMessage(message, "F2");
  assert.equal(entries.length, 8);
  assert.deepEqual(entries[0], { leagueCode: "F2", number: 2, discordId: "111111111111111111", name: null, countryCode: "NL", eaName: "Vito_MV3" });
  assert.deepEqual(entries[2], { leagueCode: "F2", number: 15, discordId: "333333333333333333", name: null, countryCode: "CH", eaName: "tomshovav" });
});

test("strips markdown but keeps underscores", () => {
  const entries = parseRosterMessage(message, "F2");
  assert.equal(entries.find((entry) => entry.number === 34)?.eaName, "Levicanarios1");
  assert.equal(entries.find((entry) => entry.number === 35)?.eaName, "Txrben07");
  assert.equal(entries.find((entry) => entry.number === 2)?.eaName, "Vito_MV3");
});

test("free numbers are skipped, nickname mentions work", () => {
  const entries = parseRosterMessage(message, "F2");
  assert.ok(!entries.some((entry) => entry.number === 9 || entry.number === 40));
  assert.equal(entries.find((entry) => entry.number === 36)?.discordId, "666666666666666666");
});

test("England flag becomes GB, missing flag stays empty", () => {
  const entries = parseRosterMessage(message, "F2");
  assert.equal(entries.find((entry) => entry.number === 41)?.countryCode, "GB");
  assert.equal(entries.find((entry) => entry.number === 41)?.eaName, "BritDriver");
  assert.equal(entries.find((entry) => entry.number === 42)?.countryCode, null);
  assert.equal(entries.find((entry) => entry.number === 42)?.eaName, "NoFlagName");
});

test("finds the league in the channel name", () => {
  assert.equal(rosterChannelLeague("🔢︙f2-fahrernummer"), "F2");
  assert.equal(rosterChannelLeague("f6-fahrernummer"), "F6");
  assert.equal(rosterChannelLeague("f2-chat"), null);
});

test("newer messages win", () => {
  const roster = mergeRoster([
    { leagueCode: "F2", content: "8 - <@222222222222222222> 🇨🇿 Garrovin" },
    { leagueCode: "F3", content: "17 - <@222222222222222222> 🇨🇿 Garrovin" },
  ]);
  assert.equal(roster.get("222222222222222222")?.number, 17);
  assert.equal(roster.get("222222222222222222")?.leagueCode, "F3");
});

test("lines without @mention are read by name", () => {
  const entries = parseRosterMessage(
    [
      "13 - Louis Senna [F2] 🇩🇪 soulix013",
      "20 - PASI_FTS 🇩🇪 PASI_FTS",
      "21 - Peter Verstappen [F2] Peter78721",
      "22 - Nur Ein Name",
      "26 -",
    ].join("\n"),
    "F2",
  );
  assert.deepEqual(entries[0], { leagueCode: "F2", number: 13, discordId: null, name: "Louis Senna [F2]", countryCode: "DE", eaName: "soulix013" });
  assert.deepEqual(entries[1], { leagueCode: "F2", number: 20, discordId: null, name: "PASI_FTS", countryCode: "DE", eaName: "PASI_FTS" });
  assert.equal(entries[2].name, "Peter Verstappen [F2]");
  assert.equal(entries[2].eaName, "Peter78721");
  assert.equal(entries[3].name, "Nur Ein Name");
  assert.equal(entries[3].eaName, null);
  assert.equal(entries.length, 4);
});

test("name keys ignore league tags, case and accents", () => {
  assert.equal(rosterNameKey("Louis Senna [F2]"), rosterNameKey("louis senna F2"));
  assert.equal(rosterNameKey("Max Goozle F4 CoTC"), "maxgoozle");
  assert.equal(rosterNameKey("Thierry Méndes F2"), "thierrymendes");
  assert.equal(rosterNameKey("Steffen Tigges [F2/CoTC]"), "steffentigges");
});

test("matchRosterName: exact first, then a unique similar name in the own league", async () => {
  const { matchRosterName } = await import("./driver-roster-parse");
  const line = (item: string, leagueCode: string, ...names: string[]) => ({ item, leagueCode, keys: new Set(names.map(rosterNameKey)) });
  const lines = [line("pasi-f6", "F6", "[F6] Pasi", "Pasi_EA"), line("pasta-f2", "F2", "Pastaman"), line("max-f6", "F6", "Max")];

  assert.deepEqual(matchRosterName([rosterNameKey("PASI_FTS")], "F6", lines), { kind: "similar", item: "pasi-f6", key: "pasi" });
  assert.deepEqual(matchRosterName([rosterNameKey("Pastaman")], "F6", lines), { kind: "exact", item: "pasta-f2", key: "pastaman" });
  // Similar names only inside the own league.
  assert.deepEqual(matchRosterName([rosterNameKey("PASI_FTS")], "F2", lines), { kind: "none" });
  // Too short to guess ("max" < 4 characters).
  assert.deepEqual(matchRosterName([rosterNameKey("Maximilian")], "F6", lines), { kind: "none" });
  // Two similar lines → nothing is guessed.
  const doubled = [...lines, line("pasif-f6", "F6", "PasiF")];
  assert.deepEqual(matchRosterName([rosterNameKey("PASI_FTS")], "F6", doubled), { kind: "ambiguous", count: 2 });
});
