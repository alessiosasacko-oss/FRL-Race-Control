import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_EINTEILUNG_SETTINGS, nicknameWithLeague, parseEinteilungHtml, parseEinteilungSettings, parseSheetLink, planEinteilung } from "./einteilung";

const html = `<style>.s0{background-color:#356854;}.s1{background-color:#00ffff;}.s2{background-color:#ff9900;}.s3{background-color:#ffffff;}</style>
<table>
<tr><td class="s0">Gamertag</td><td class="s0">Durchschnitt</td><td class="s0">Marktwert</td><td class="s3"></td><td class="s3"></td></tr>
<tr><td class="s1">Julian Vettel [F1]</td><td class="s3">128000</td><td class="s3">10</td><td class="s1">1</td><td class="s3">8 - 12 Mio</td></tr>
<tr><td class="s2">Niklas Gundi<br></td><td class="s3">128763</td><td class="s3">11,5</td><td class="s2">1</td><td class="s3">8 - 12 Mio</td></tr>
<tr><td class="s3">Ohne Farbe</td><td class="s3">131000</td><td class="s3">0</td><td></td><td></td></tr>
</table>`;

test("reads league from cell colour and market value in Mio", () => {
  const sheet = parseEinteilungHtml(html);
  assert.deepEqual(sheet.legend.map((entry) => [entry.league, entry.color]), [["F1", "#00ffff"], ["F2", "#ff9900"]]);
  assert.deepEqual(sheet.rows.map((row) => [row.name, row.league, row.averageMs, row.marketValueEuro]), [
    ["Julian Vettel", "F1", 128000, 10_000_000],
    ["Niklas Gundi", "F2", 128763, 11_500_000],
    ["Ohne Farbe", null, 131000, 0],
  ]);
});

test("sheet link gives id and gid", () => {
  assert.deepEqual(parseSheetLink("https://docs.google.com/spreadsheets/d/1a0k0tse69qXROb0tBZQMa-7BGPZQiy6govEIENNk19k/edit?gid=1969540097#gid=1969540097"), { id: "1a0k0tse69qXROb0tBZQMa-7BGPZQiy6govEIENNk19k", gid: "1969540097" });
  assert.equal(parseSheetLink("https://example.com"), null);
});

test("nickname tag is replaced or appended", () => {
  assert.equal(nicknameWithLeague("Julian Vettel [F1]", "F2"), "Julian Vettel [F2]");
  assert.equal(nicknameWithLeague("Max [F3/TC]", "F1"), "Max [F1/TC]");
  assert.equal(nicknameWithLeague("Niklas Gundi", "F4"), "Niklas Gundi [F4]");
});

test("plan adds league roles, removes other league roles, keeps the rest", () => {
  const settings = parseEinteilungSettings({ ...DEFAULT_EINTEILUNG_SETTINGS, leagueRoles: { F1: ["100001"], F2: ["100002", "200002"] }, everyoneRoles: ["900009"] });
  const plan = planEinteilung(
    [{ gamertag: "Julian Vettel [F1]", name: "Julian Vettel", league: "F2", averageMs: 1, marketValueEuro: 1 }, { gamertag: "Nobody", name: "Nobody", league: "F1", averageMs: 1, marketValueEuro: 1 }],
    [{ discordId: "5", nickname: "Julián Vettel [F1]", globalName: null, username: "jv", roles: ["100001", "900009", "777777"] }],
    settings,
  );
  assert.equal(plan[0].discordId, "5");
  assert.deepEqual(plan[0].addRoles.sort(), ["100002", "200002"]);
  assert.deepEqual(plan[0].removeRoles, ["100001"]);
  assert.deepEqual(plan[0].nickname, { from: "Julián Vettel [F1]", to: "Julián Vettel [F2]" });
  assert.equal(plan[1].discordId, null);
});

test("duplicate sheet rows: first row wins for same league, nothing for different leagues", () => {
  const settings = parseEinteilungSettings({ leagueRoles: { F1: ["100001"], F2: ["100002"] } });
  const member = { discordId: "5", nickname: "Tom Holland", globalName: null, username: "th", roles: [] };
  const same = planEinteilung([
    { gamertag: "Tom Holland", name: "Tom Holland", league: "F1", averageMs: 1, marketValueEuro: 1 },
    { gamertag: "Tom Holland", name: "Tom Holland", league: "F1", averageMs: 2, marketValueEuro: 1 },
  ], [member], settings);
  assert.deepEqual(same.map((row) => row.addRoles), [["100001"], []]);
  const different = planEinteilung([
    { gamertag: "Tom Holland", name: "Tom Holland", league: "F1", averageMs: 1, marketValueEuro: 1 },
    { gamertag: "Tom Holland", name: "Tom Holland", league: "F2", averageMs: 2, marketValueEuro: 1 },
  ], [member], settings);
  assert.deepEqual(different.map((row) => row.addRoles), [[], []]);
  assert.ok(different.every((row) => row.warning));
});

test("trailing league text in the gamertag is not part of the name", () => {
  const sheet = parseEinteilungHtml(html.replace("Julian Vettel [F1]", "Klaus Tentakel F1!!!"));
  assert.equal(sheet.rows[0].name, "Klaus Tentakel");
});
