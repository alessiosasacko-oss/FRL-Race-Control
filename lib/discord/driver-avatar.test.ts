import assert from "node:assert/strict";
import { test } from "node:test";
import { isDiscordDefaultImage, nextDriverImage } from "./driver-avatar";

const discord = "https://cdn.discordapp.com/avatars/1/abc.png?size=256";
const newer = "https://cdn.discordapp.com/avatars/1/def.png?size=256";
const upload = "https://xyz.supabase.co/storage/v1/object/public/driver-images/drivers/4/a.webp";

test("Discord profile picture is the standard picture", () => {
  assert.equal(nextDriverImage(null, discord), discord);
  assert.equal(nextDriverImage(discord, newer), newer);
  assert.equal(nextDriverImage(discord, discord), undefined);
});

test("own uploads are never replaced", () => {
  assert.equal(nextDriverImage(upload, discord), undefined);
  assert.equal(nextDriverImage(upload, null), undefined);
});

test("removed Discord picture clears the standard picture, unknown member changes nothing", () => {
  assert.equal(nextDriverImage(discord, null), null);
  assert.equal(nextDriverImage(null, null), undefined);
  assert.equal(nextDriverImage(discord, undefined), undefined);
  assert.equal(nextDriverImage(null, "https://evil.example/x.png"), undefined);
});

test("isDiscordDefaultImage", () => {
  assert.equal(isDiscordDefaultImage(null), true);
  assert.equal(isDiscordDefaultImage(discord), true);
  assert.equal(isDiscordDefaultImage(upload), false);
});
