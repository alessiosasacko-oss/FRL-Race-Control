import assert from "node:assert/strict";
import { test } from "node:test";
import { applyGridPenalties } from "./grid-penalty";

const field = (size: number, penalties: Record<number, number> = {}) =>
  Array.from({ length: size }, (_, index) => ({ driverId: index + 1, position: index + 1, gridPenalty: penalties[index + 1] ?? 0 }));
const order = (grid: Map<number, number>) => [...grid.entries()].sort((a, b) => a[1] - b[1]).map(([driverId]) => driverId);

test("no penalties keeps the qualifying order", () => {
  assert.deepEqual(order(applyGridPenalties(field(5))), [1, 2, 3, 4, 5]);
});

test("P10 with 5 places starts 15th, P11–P15 move up one", () => {
  const grid = applyGridPenalties(field(20, { 10: 5 }));
  assert.equal(grid.get(10), 15);
  assert.equal(grid.get(11), 10);
  assert.equal(grid.get(15), 14);
  assert.equal(grid.get(16), 16);
});

test("a penalty never pushes beyond the back of the grid", () => {
  const grid = applyGridPenalties(field(20, { 18: 10 }));
  assert.equal(grid.get(18), 20);
  assert.equal(grid.get(20), 19);
});

test("two penalties on the same spot: the better qualifier stays ahead, behind P15", () => {
  const grid = applyGridPenalties(field(20, { 5: 10, 10: 5 }));
  assert.ok(grid.get(15)! < grid.get(5)!);
  assert.equal(grid.get(10), grid.get(5)! + 1);
  assert.equal(new Set(grid.values()).size, 20);
});

test("several drivers sent to the back fill it in qualifying order", () => {
  const grid = applyGridPenalties(field(6, { 1: 20, 2: 20 }));
  assert.deepEqual(order(grid), [3, 4, 5, 6, 1, 2]);
});

test("positions with gaps (unsorted input) still give 1..n", () => {
  const grid = applyGridPenalties([{ driverId: 7, position: 9 }, { driverId: 8, position: 2, gridPenalty: 3 }, { driverId: 9, position: 5 }]);
  assert.deepEqual(order(grid), [9, 7, 8]);
});
