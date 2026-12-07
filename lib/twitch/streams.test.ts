import assert from "node:assert/strict";
import { test } from "node:test";
import { chunkLogins, liveSince, parseStreams } from "./streams";

test("parseStreams keeps live streams and sizes the thumbnail", () => {
  const streams = parseStreams({ data: [
    { user_login: "Alessio_FRL", user_name: "Alessio_FRL", type: "live", title: "F3 Rennen", game_name: "F1 25", viewer_count: 42, started_at: "2026-12-07T19:00:00Z", thumbnail_url: "https://static-cdn.jtvnw.net/previews-ttv/live_user_alessio_frl-{width}x{height}.jpg" },
    { user_login: "rerun", type: "" },
    { nonsense: true },
  ] }, "123");
  assert.equal(streams.length, 1);
  assert.equal(streams[0].login, "alessio_frl");
  assert.equal(streams[0].viewers, 42);
  assert.equal(streams[0].thumbnailUrl, "https://static-cdn.jtvnw.net/previews-ttv/live_user_alessio_frl-640x360.jpg?v=123");
  assert.deepEqual(parseStreams(null), []);
  assert.deepEqual(parseStreams({ error: "Unauthorized" }), []);
});

test("chunkLogins: 250 channels → 3 requests, no doubles", () => {
  const logins = Array.from({ length: 250 }, (_, index) => `fahrer_${index}`);
  const chunks = chunkLogins([...logins, "FAHRER_0"]);
  assert.deepEqual(chunks.map((chunk) => chunk.length), [100, 100, 50]);
});

test("liveSince", () => {
  const now = Date.parse("2026-12-07T20:12:00Z");
  assert.equal(liveSince("2026-12-07T19:00:00Z", now), "seit 1 Std. 12 Min.");
  assert.equal(liveSince("2026-12-07T20:05:00Z", now), "seit 7 Min.");
  assert.equal(liveSince("kaputt", now), "");
});

test("parseTwitchUser", async () => {
  const { parseTwitchUser } = await import("./streams");
  const user = parseTwitchUser({ data: [{ id: "1", login: "Alessio_FRL", display_name: "Alessio_FRL", profile_image_url: "https://static-cdn.jtvnw.net/x.png", broadcaster_type: "affiliate" }] });
  assert.equal(user?.login, "alessio_frl");
  assert.equal(user?.imageUrl, "https://static-cdn.jtvnw.net/x.png");
  assert.equal(parseTwitchUser({ data: [] }), null);
  assert.equal(parseTwitchUser(null), null);
});
