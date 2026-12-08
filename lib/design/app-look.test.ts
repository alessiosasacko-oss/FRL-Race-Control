import assert from "node:assert/strict";
import test from "node:test";
import { activeSpecial, DEFAULT_APP_LOOK, parseAppSpecial, resolveAppDesign } from "./app-look";

test("own choice wins unless the design is fixed for everyone", () => {
  const look = { ...DEFAULT_APP_LOOK, defaultDesign: "remake" as const };
  assert.equal(resolveAppDesign(undefined, look), "remake");
  assert.equal(resolveAppDesign("klassisch", look), "klassisch");
  assert.equal(resolveAppDesign("neu", DEFAULT_APP_LOOK), "remake");
  assert.equal(resolveAppDesign("klassisch", { ...look, lockDesign: true }), "remake");
});

test("special design only inside its time span", () => {
  const look = { ...DEFAULT_APP_LOOK, special: "WEIHNACHTEN" as const, specialFrom: new Date("2026-12-01T00:00:00Z"), specialUntil: new Date("2026-12-27T00:00:00Z") };
  assert.equal(activeSpecial(look, new Date("2026-11-30T12:00:00Z")), null);
  assert.equal(activeSpecial(look, new Date("2026-12-24T18:00:00Z")), "WEIHNACHTEN");
  assert.equal(activeSpecial(look, new Date("2026-12-27T00:00:00Z")), null);
  assert.equal(activeSpecial({ ...look, specialFrom: null, specialUntil: null }, new Date("2030-01-01")), "WEIHNACHTEN");
  assert.equal(activeSpecial(DEFAULT_APP_LOOK), null);
  assert.equal(parseAppSpecial("OSTERN"), "OSTERN");
  assert.equal(parseAppSpecial("x"), "NONE");
});

test("datetime-local fields are German time", async () => {
  const { berlinLocalToDate, dateToBerlinLocal } = await import("./app-look");
  assert.equal(berlinLocalToDate("2026-12-24T18:00")?.toISOString(), "2026-12-24T17:00:00.000Z");
  assert.equal(berlinLocalToDate("2026-07-01T12:00")?.toISOString(), "2026-07-01T10:00:00.000Z");
  assert.equal(berlinLocalToDate(""), null);
  assert.equal(dateToBerlinLocal(new Date("2026-12-24T17:00:00Z")), "2026-12-24T18:00");
});
