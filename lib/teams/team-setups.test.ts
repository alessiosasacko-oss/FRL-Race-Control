import assert from "node:assert/strict";
import test from "node:test";
import {
  isTeamSetupImagePath,
  normalizeVideoUrl,
  parseTeamSetupForm,
  storedSetupValues,
  storedVideoLinks,
} from "./setup-input";
import { teamAccessReason, type TeamMembership } from "./team-access";

function form(entries: Array<[string, string]>) {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
}

const image = "team-setups/7/0f8fad5b-d9cb-469f-a165-70867728950e.webp";

test("a setup with only fixed values is valid", () => {
  const result = parseTeamSetupForm(
    form([
      ["trackId", "3"],
      ["title", "Monza Quali"],
      ["sessionType", "QUALIFYING"],
      ["value.frontWing", " 8 "],
      ["value.unknownField", "x"],
    ]),
    7,
  );
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.deepEqual(result.data.values, { frontWing: "8" });
    assert.equal(result.data.sessionType, "QUALIFYING");
    assert.equal(result.data.conditions, "DRY");
  }
});

test("a setup with only notes, screenshots or videos is valid too", () => {
  const notesOnly = parseTeamSetupForm(form([["trackId", "1"], ["title", "Spa"], ["notes", "Low DF, ERS ab Kurve 5"]]), 7);
  assert.equal(notesOnly.ok, true);
  const imageOnly = parseTeamSetupForm(form([["trackId", "1"], ["title", "Spa"], ["imagePaths", JSON.stringify([image])]]), 7);
  assert.equal(imageOnly.ok, true);
  const videoOnly = parseTeamSetupForm(form([["trackId", "1"], ["title", "Spa"], ["videoLabel", "Hotlap"], ["videoUrl", "https://youtu.be/abc"]]), 7);
  assert.equal(videoOnly.ok, true);
  if (videoOnly.ok) assert.deepEqual(videoOnly.data.videoLinks, [{ label: "Hotlap", url: "https://youtu.be/abc" }]);
});

test("an empty setup is rejected", () => {
  const result = parseTeamSetupForm(form([["trackId", "1"], ["title", "Leer"]]), 7);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.errors.content);
});

test("screenshots of another team are rejected", () => {
  const result = parseTeamSetupForm(form([["trackId", "1"], ["title", "Spa"], ["imagePaths", JSON.stringify([image])]]), 8);
  assert.equal(result.ok, false);
  assert.equal(isTeamSetupImagePath(image, 7), true);
  assert.equal(isTeamSetupImagePath("team-setups/7/../../x.webp", 7), false);
});

test("only https video links are accepted", () => {
  assert.equal(normalizeVideoUrl("javascript:alert(1)"), null);
  assert.equal(normalizeVideoUrl("http://youtube.com/watch?v=1"), null);
  assert.equal(normalizeVideoUrl("https://medal.tv/clip/1"), "https://medal.tv/clip/1");
  const result = parseTeamSetupForm(form([["trackId", "1"], ["title", "Spa"], ["videoLabel", "ERS"], ["videoUrl", "ftp://x"]]), 7);
  assert.equal(result.ok, false);
});

test("stored JSON is read defensively", () => {
  assert.deepEqual(storedSetupValues({ frontWing: "10", evil: "x", rearWing: 5 }), { frontWing: "10" });
  assert.deepEqual(storedVideoLinks([{ label: "", url: "https://x.tv/1" }, { url: "javascript:x" }, 3]), [{ label: "Video", url: "https://x.tv/1" }]);
});

const none: TeamMembership = {
  isAdmin: false,
  driverOrganizationIds: new Set(),
  principalOrganizationIds: new Set(),
  discordRoleIds: new Set(),
};

test("team area: app members OR Discord role holders get access", () => {
  const ferrari = { id: 1, discordRoleId: "123456789012345678" };
  assert.equal(teamAccessReason(none, ferrari), null);
  assert.equal(teamAccessReason({ ...none, driverOrganizationIds: new Set([1]) }, ferrari), "DRIVER");
  assert.equal(teamAccessReason({ ...none, principalOrganizationIds: new Set([1]) }, ferrari), "PRINCIPAL");
  assert.equal(teamAccessReason({ ...none, discordRoleIds: new Set(["123456789012345678"]) }, ferrari), "DISCORD_ROLE");
  assert.equal(teamAccessReason({ ...none, isAdmin: true }, ferrari), "ADMIN");
});

test("team area: another team's membership or role never opens it", () => {
  const ferrari = { id: 1, discordRoleId: "123456789012345678" };
  assert.equal(teamAccessReason({ ...none, driverOrganizationIds: new Set([2]), discordRoleIds: new Set(["999999999999999999"]) }, ferrari), null);
  assert.equal(teamAccessReason({ ...none, discordRoleIds: new Set(["123456789012345678"]) }, { id: 2, discordRoleId: null }), null);
});
