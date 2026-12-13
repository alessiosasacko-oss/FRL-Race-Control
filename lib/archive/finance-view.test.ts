import assert from "node:assert/strict";
import { test } from "node:test";
import type { FinanceArchiveEntry } from "./finance";
import { buildFinanceSeasonView, formatEuroShort } from "./finance-view";

let id = 0;
const entry = (part: Partial<FinanceArchiveEntry>): FinanceArchiveEntry => ({ id: ++id, kind: "INFO", date: null, team: null, league: null, driver: null, title: "", amount: null, detail: null, ...part });

test("Saison wird für die Seite aufbereitet", () => {
  const view = buildFinanceSeasonView([
    entry({ kind: "BILANZ", team: "McLaren", league: "F1", title: "Singapur", amount: -241000 }),
    entry({ kind: "BILANZ", team: "McLaren", league: "F2", title: "Singapur", amount: 4255000 }),
    entry({ kind: "BILANZ", team: "Mercedes", league: "F1", title: "Singapur", amount: 1688000 }),
    entry({ kind: "BILANZ", team: "McLaren", title: "Madrid", amount: -5000000 }),
    entry({ kind: "KONTOSTAND", team: "McLaren", title: "nach Singapur", amount: 182348000 }),
    entry({ kind: "KONTOSTAND", team: "Mercedes", title: "nach Singapur", amount: 245999000 }),
    entry({ kind: "HAUPTSPONSOR", team: "McLaren", title: "Xiaomi", amount: 130000000, detail: "Top 1 TCWM" }),
    entry({ kind: "NEBENSPONSOR", title: "Tipico", amount: 30000000 }),
    entry({ kind: "MARKTWERT", league: "F2", driver: "B", amount: 1 }),
    entry({ kind: "MARKTWERT", league: "F1", driver: "A", amount: 5 }),
  ]);
  assert.deepEqual(view.teams, ["Mercedes", "McLaren"]);
  assert.equal(view.events[0].totals.McLaren, 4014000);
  assert.equal(view.events[0].leagues.F2.McLaren, 4255000);
  assert.equal(view.seasonTotals.McLaren, -986000);
  assert.equal(view.sponsors[0].team, "McLaren");
  assert.equal(view.catalog.length, 1);
  assert.deepEqual(view.marketValues.map((group) => group.league), ["F1", "F2"]);
});

test("Beträge kurz formatiert", () => {
  assert.equal(formatEuroShort(182348000), "182,35 Mio. €");
  assert.equal(formatEuroShort(-850000, true), "−850.000 €");
  assert.equal(formatEuroShort(2000000, true), "+2 Mio. €");
});
