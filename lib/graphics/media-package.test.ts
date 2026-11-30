import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ResultSession } from "@/domain/enums";
import { mediaFileName, mediaItemsForSessions } from "./media-package";
import { createZip, crc32 } from "./zip";

test("media package follows the published sessions in posting order", () => {
  assert.deepEqual(mediaItemsForSessions([ResultSession.Qualifying]).map((item) => item.type), ["QUALIFYING_CLASSIFICATION", "POLE", "FRONT_ROW"]);
  const full = mediaItemsForSessions([ResultSession.Race, ResultSession.Qualifying]);
  assert.equal(full.length, 10);
  assert.equal(full.find((item) => item.type === "GRID")?.defaultSelected, false);
  assert.equal(mediaFileName({ leagueCode: "FRL-F2", round: 1, type: "RACE_CLASSIFICATION" }), "FRLF2-R01-04-rennergebnis.png");
  assert.equal(mediaFileName({ leagueCode: "F2", round: 12, type: "GLOBAL_TCWM" }), "F2-R12-99-gesamt-tcwm.png");
});

test("zip archives open with the system unzip and keep every file intact", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  const files = [{ name: "F2-R01-01-quali.png", data: new Uint8Array([1, 2, 3]) }, { name: "Ä-Ö.png", data: new Uint8Array(5000).fill(7) }];
  const directory = mkdtempSync(path.join(tmpdir(), "zip-"));
  const archive = path.join(directory, "test.zip");
  writeFileSync(archive, createZip(files));
  try {
    const listing = execFileSync("unzip", ["-l", archive], { encoding: "utf8" });
    assert.match(listing, /F2-R01-01-quali\.png/);
    execFileSync("unzip", ["-t", archive], { encoding: "utf8" });
  } catch (error: unknown) {
    if ((error as { code?: string }).code === "ENOENT") return; // unzip not installed
    throw error;
  }
});
