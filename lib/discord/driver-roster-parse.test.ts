import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeRoster, parseRosterMessage, rosterChannelLeague } from "./driver-roster-parse";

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
  assert.deepEqual(entries[0], { leagueCode: "F2", number: 2, discordId: "111111111111111111", countryCode: "NL", eaName: "Vito_MV3" });
  assert.deepEqual(entries[2], { leagueCode: "F2", number: 15, discordId: "333333333333333333", countryCode: "CH", eaName: "tomshovav" });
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
