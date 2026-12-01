import assert from "node:assert/strict";
import test from "node:test";
import { Role } from "@/domain/enums";
import { DEFAULT_FRL_TEAMS, matchAppRole, matchLeagueRole, matchTeamRole, membersToProvision } from "./role-matching";

const roles = [
  { id: "1", name: "F1" }, { id: "2", name: "FRL F2" }, { id: "3", name: "Formel 3" }, { id: "4", name: "F4 Fahrer" },
  { id: "10", name: "Scuderia Ferrari" }, { id: "11", name: "Red Bull" }, { id: "12", name: "Racing Bulls" }, { id: "13", name: "MCL" },
  { id: "20", name: "Inhaber" }, { id: "21", name: "Co-Inhaber" }, { id: "22", name: "Race Control" }, { id: "23", name: "Tabellen" },
  { id: "24", name: "Teamchef" }, { id: "25", name: "Co-Teamchef" }, { id: "26", name: "Fahrer" }, { id: "27", name: "F10 Legends" },
];

test("league roles are recognised by series number", () => {
  assert.equal(matchLeagueRole("F1", roles), "1");
  assert.equal(matchLeagueRole("FRL-F2", roles), "2");
  assert.equal(matchLeagueRole("F3", roles), "3");
  assert.equal(matchLeagueRole("F4", roles), "4");
  assert.equal(matchLeagueRole("F5", roles), null);
});

test("team roles: full name, short name and aliases; Red Bull and Racing Bulls stay apart", () => {
  const team = (name: string) => DEFAULT_FRL_TEAMS.find((candidate) => candidate.name === name)!;
  assert.equal(matchTeamRole(team("Ferrari"), roles), "10");
  assert.equal(matchTeamRole(team("Red Bull Racing"), roles), "11");
  assert.equal(matchTeamRole(team("Racing Bulls"), roles), "12");
  assert.equal(matchTeamRole(team("McLaren"), roles), "13");
  assert.equal(matchTeamRole(team("Haas"), roles), null);
});

test("app roles by German or English name; Co-roles are not mixed up", () => {
  assert.equal(matchAppRole(Role.Admin, roles), "20");
  assert.equal(matchAppRole(Role.CoOwner, roles), "21");
  assert.equal(matchAppRole(Role.SuperAdmin, roles), "22");
  assert.equal(matchAppRole(Role.TableEditor, roles), "23");
  assert.equal(matchAppRole(Role.TeamPrincipal, roles), "24");
  assert.equal(matchAppRole(Role.CoTeamPrincipal, roles), "25");
  assert.equal(matchAppRole(Role.Driver, roles), "26");
});

test("members with a league or app role get an account; known and unrelated members do not", () => {
  const members = [{ discordId: "a", roles: ["2"] }, { discordId: "b", roles: ["23"] }, { discordId: "c", roles: ["99"] }, { discordId: "d", roles: ["2"] }];
  const result = membersToProvision({ members, knownDiscordIds: new Set(["d"]), leagueRoleIds: new Set(["2"]), appRoleIds: new Set(["23"]) });
  assert.deepEqual(result.map((member) => member.discordId), ["a", "b"]);
});
