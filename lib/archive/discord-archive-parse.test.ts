import { test } from "node:test";
import assert from "node:assert/strict";
import { archiveChannelLeague, cleanRaceName, isArchiveResultChannel, latestPerRace, parseArchiveCaption, pickTableImages, type ArchiveScanEntry } from "./discord-archive-parse";

test("caption: round, season, flag and sprint", () => {
  assert.deepEqual(parseArchiveCaption("<@&123> R8 S7 Offizielle Endergebnisse 🇨🇳"), { season: 7, round: 8, sprint: false, countryCode: "CN" });
  assert.deepEqual(parseArchiveCaption("@F1 R9 S7 Offizielle Endergebnisse ❓"), { season: 7, round: 9, sprint: false, countryCode: null });
  assert.deepEqual(parseArchiveCaption("**R03 S6** Sprint Ergebnisse 🇶🇦"), { season: 6, round: 3, sprint: true, countryCode: "QA" });
  assert.deepEqual(parseArchiveCaption("Season 5 Runde 12 Endergebnis 🇦🇪"), { season: 5, round: 12, sprint: false, countryCode: "AE" });
  assert.equal(parseArchiveCaption("Glückwunsch an alle!"), null);
  assert.equal(parseArchiveCaption("R8 ohne Saison"), null);
});

test("channel league and result channels", () => {
  assert.equal(archiveChannelLeague("🏁┇f1-ergebnisse"), "F1");
  assert.equal(archiveChannelLeague("f6-tabellen"), "F6");
  assert.equal(archiveChannelLeague("allgemein"), null);
  assert.equal(isArchiveResultChannel("🏁┇f3-ergebnisse"), true);
  assert.equal(isArchiveResultChannel("🥇┇f3-tabellen"), false);
  assert.equal(isArchiveResultChannel("ticket-0245"), false);
});

test("only wide screenshots count as result tables", () => {
  const files = [
    { filename: "a.png", content_type: "image/png", width: 1920, height: 1080 },
    { filename: "pole.png", content_type: "image/png", width: 1080, height: 1350 },
    { filename: "quali.png", content_type: "image/png", width: 1920, height: 1080 },
    { filename: "notes.txt", content_type: "text/plain" },
  ];
  assert.deepEqual(pickTableImages(files).map((file) => file.filename), ["a.png", "quali.png"]);
  assert.deepEqual(pickTableImages([{ filename: "x.jpg" }, { filename: "y.jpg" }]).map((file) => file.filename), ["x.jpg", "y.jpg"]);
});

test("newest post of a race wins", () => {
  const base: ArchiveScanEntry = { channelId: "1", messageId: "100", league: "F1", season: 7, round: 8, sprint: false, countryCode: "CN", tables: 2, postedAt: "" };
  const result = latestPerRace([base, { ...base, messageId: "105" }, { ...base, round: 2, messageId: "50" }]);
  assert.deepEqual(result.map((entry) => [entry.round, entry.messageId]), [[2, "50"], [8, "105"]]);
});

test("race names lose the year and shouting", () => {
  assert.equal(cleanRaceName("SHANGHAI GRAND PRIX 2026"), "Shanghai Grand Prix");
  assert.equal(cleanRaceName("Großer Preis von Monaco"), "Großer Preis von Monaco");
  assert.equal(cleanRaceName("  "), null);
});
