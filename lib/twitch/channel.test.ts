import assert from "node:assert/strict";
import { test } from "node:test";
import { embedParent, normalizeTwitchLogin, parseWatchList, toggleWatch, twitchPlayerUrl } from "./channel";

test("normalizeTwitchLogin accepts names, @names and links", () => {
  assert.equal(normalizeTwitchLogin("Alessio_FRL"), "alessio_frl");
  assert.equal(normalizeTwitchLogin("@Alessio_FRL"), "alessio_frl");
  assert.equal(normalizeTwitchLogin("twitch.tv/Alessio_FRL"), "alessio_frl");
  assert.equal(normalizeTwitchLogin("https://www.twitch.tv/alessio_frl/videos?filter=all"), "alessio_frl");
  assert.equal(normalizeTwitchLogin("  "), null);
  assert.equal(normalizeTwitchLogin("kein name mit leerzeichen"), "invalid");
  assert.equal(normalizeTwitchLogin("https://youtube.com/@alessio"), "invalid");
  assert.equal(normalizeTwitchLogin("a".repeat(26)), "invalid");
});

test("player url carries channel and parent", () => {
  const url = new URL(twitchPlayerUrl("alessio_frl", "frl-race-control.vercel.app", true));
  assert.equal(url.host, "player.twitch.tv");
  assert.equal(url.searchParams.get("channel"), "alessio_frl");
  assert.equal(url.searchParams.get("parent"), "frl-race-control.vercel.app");
  assert.equal(url.searchParams.get("muted"), "true");
  assert.equal(embedParent("localhost:3000"), "localhost");
  assert.equal(embedParent(null), "frl-race-control.vercel.app");
});

test("watch list: only live channels, no doubles, at most four", () => {
  const allowed = new Set(["a_one", "b_two", "c_three", "d_four", "e_five"]);
  assert.deepEqual(parseWatchList("a_one,x_unknown,A_ONE,b_two", allowed), ["a_one", "b_two"]);
  assert.deepEqual(parseWatchList("a_one,b_two,c_three,d_four,e_five", allowed), ["a_one", "b_two", "c_three", "d_four"]);
  assert.deepEqual(toggleWatch(["a_one", "b_two"], "a_one"), ["b_two"]);
  assert.deepEqual(toggleWatch(["a_one", "b_two", "c_three", "d_four"], "e_five"), ["b_two", "c_three", "d_four", "e_five"]);
});
