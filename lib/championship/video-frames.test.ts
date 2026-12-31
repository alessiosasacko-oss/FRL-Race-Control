import assert from "node:assert/strict";
import { test } from "node:test";

import { findStillSegments, formatVideoTime, frameDifference, isVideoFile, sampleStep, type FrameSignature } from "./video-frames";

const SIZE = 64 * 36;

/** A "screen": a fixed stripe pattern, so it has detail to read. */
function screen(seed: number): Uint8Array {
  const pixels = new Uint8Array(SIZE);
  for (let index = 0; index < SIZE; index += 1) pixels[index] = ((index * (seed + 3)) % 7) * 30 + seed;
  return pixels;
}

/** Moving race footage: every sample looks different. */
function noise(index: number): Uint8Array {
  const pixels = new Uint8Array(SIZE);
  let value = index * 7919 + 17;
  for (let position = 0; position < SIZE; position += 1) {
    value = (value * 1103515245 + 12345) % 2147483648;
    pixels[position] = value % 256;
  }
  return pixels;
}

function timeline(parts: Array<{ seconds: number; screen?: number }>): FrameSignature[] {
  const samples: FrameSignature[] = [];
  let time = 0;
  for (const part of parts) {
    for (let second = 0; second < part.seconds; second += 1) {
      samples.push({ time, pixels: part.screen === undefined ? noise(time) : screen(part.screen) });
      time += 1;
    }
  }
  return samples;
}

test("finds each still result screen in video order and skips moving footage", () => {
  const samples = timeline([{ seconds: 20 }, { seconds: 5, screen: 1 }, { seconds: 3 }, { seconds: 4, screen: 2 }, { seconds: 10 }]);
  const segments = findStillSegments(samples, { limit: 8 });
  assert.equal(segments.length, 2);
  assert.deepEqual(segments.map((segment) => [segment.start, segment.end]), [[20, 24], [28, 31]]);
  assert.ok(segments[0].pick >= 20 && segments[0].pick <= 24);
});

test("a screen shown twice is read once, and the limit keeps the longest screens", () => {
  const samples = timeline([{ seconds: 3, screen: 1 }, { seconds: 2 }, { seconds: 6, screen: 2 }, { seconds: 2 }, { seconds: 4, screen: 1 }, { seconds: 2 }, { seconds: 3, screen: 3 }]);
  const all = findStillSegments(samples, { limit: 8 });
  assert.equal(all.length, 3);
  const two = findStillSegments(samples, { limit: 2 });
  assert.equal(two.length, 2);
  assert.ok(two[0].start < two[1].start);
});

test("plain black fades and very short pauses are ignored", () => {
  const black = new Uint8Array(SIZE);
  const samples: FrameSignature[] = [
    ...[0, 1, 2, 3, 4].map((time) => ({ time, pixels: black })),
    { time: 5, pixels: noise(5) },
    { time: 6, pixels: screen(4) },
    { time: 7, pixels: noise(7) },
  ];
  assert.deepEqual(findStillSegments(samples, { limit: 8 }), []);
  assert.deepEqual(findStillSegments([], { limit: 8 }), []);
  assert.deepEqual(findStillSegments(timeline([{ seconds: 5, screen: 1 }]), { limit: 0 }), []);
});

test("helpers", () => {
  assert.equal(frameDifference(screen(1), screen(1)), 0);
  assert.ok(frameDifference(noise(1), noise(2)) > 20);
  assert.equal(sampleStep(60), 1);
  assert.equal(sampleStep(3600), 7.5);
  assert.equal(sampleStep(Number.NaN), 1);
  assert.equal(formatVideoTime(65), "1:05");
  assert.equal(formatVideoTime(3725), "1:02:05");
  assert.ok(isVideoFile({ type: "video/mp4", name: "a.mp4" }));
  assert.ok(isVideoFile({ type: "", name: "Rennen.MOV" }));
  assert.ok(!isVideoFile({ type: "image/png", name: "a.png" }));
});
