import assert from "node:assert/strict";
import { test } from "node:test";
import { runWithConcurrency } from "./concurrency";

test("every item runs once, never more than the limit at the same time", async () => {
  let running = 0;
  let peak = 0;
  const done: number[] = [];
  await runWithConcurrency(Array.from({ length: 300 }, (_, index) => index), 10, async (item) => {
    running += 1;
    peak = Math.max(peak, running);
    await new Promise((resolve) => setTimeout(resolve, 1));
    done.push(item);
    running -= 1;
  });
  assert.equal(done.length, 300);
  assert.equal(new Set(done).size, 300);
  assert.ok(peak <= 10 && peak > 1);
});

test("one failing item does not stop the rest", async () => {
  const failed: number[] = [];
  const done: number[] = [];
  await runWithConcurrency([1, 2, 3, 4], 2, async (item) => {
    if (item === 2) throw new Error("kaputt");
    done.push(item);
  }, (_error, item) => failed.push(item));
  assert.deepEqual(failed, [2]);
  assert.deepEqual(done.sort(), [1, 3, 4]);
});

test("no items: nothing happens", async () => {
  let calls = 0;
  await runWithConcurrency([], 10, async () => { calls += 1; });
  assert.equal(calls, 0);
});
