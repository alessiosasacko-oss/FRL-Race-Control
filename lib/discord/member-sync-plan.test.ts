import assert from "node:assert/strict";
import test from "node:test";
import { cleanDiscordName, freeCockpit, planMemberSync, type DiscordMember, type SyncUser } from "./member-sync-plan";

const F3 = 3, F2 = 2, FERRARI = 10, MCLAREN = 11, LEGACY = 12;
const leagueRoles = new Map([["role-f3", F3], ["role-f2", F2]]);
const teamRoles = new Map([["role-ferrari", FERRARI], ["role-mclaren", MCLAREN]]);

const member = (discordId: string, roles: string[], nickname: string | null = null): DiscordMember => ({ discordId, roles, nickname, globalName: null, username: `user${discordId}`, avatarUrl: null });
const user = (userId: number, assignment: NonNullable<SyncUser["driver"]>["assignment"], driver = true): SyncUser => ({
  userId, discordId: String(userId), displayName: `user${userId}`, avatarUrl: null,
  driver: driver ? { id: userId * 100, name: `user${userId}`, number: userId, assignment } : null,
});
const plan = (members: DiscordMember[], users: SyncUser[]) => planMemberSync({ members: new Map(members.map((value) => [value.discordId, value])), users, leagueRoles, teamRoles, syncNames: false });

test("league + team role place the driver; matching placement changes nothing", () => {
  const result = plan([member("1", ["role-f3", "role-ferrari"])], [user(1, null)]);
  assert.deepEqual(result.lineup.map((change) => [change.kind, "leagueId" in change ? change.leagueId : null, "organizationId" in change ? change.organizationId : null]), [["assign", F3, FERRARI]]);
  assert.equal(plan([member("1", ["role-f3", "role-ferrari"])], [user(1, { leagueId: F3, organizationId: FERRARI, active: true })]).lineup.length, 0);
});

test("removing the team role removes the team, removing the league role removes the placement", () => {
  const withoutTeam = plan([member("1", ["role-f3"])], [user(1, { leagueId: F3, organizationId: FERRARI, active: true })]);
  assert.equal(withoutTeam.lineup[0].kind, "assign");
  assert.equal((withoutTeam.lineup[0] as { organizationId: number | null }).organizationId, null);
  const withoutLeague = plan([member("1", [])], [user(1, { leagueId: F3, organizationId: FERRARI, active: true })]);
  assert.equal(withoutLeague.lineup[0].kind, "remove");
  const leftServer = plan([], [user(1, { leagueId: F3, organizationId: null, active: true })]);
  assert.equal(leftServer.lineup[0].kind, "remove");
});

test("teams and leagues without a Discord role are never touched", () => {
  assert.equal(plan([member("1", ["role-f3"])], [user(1, { leagueId: F3, organizationId: LEGACY, active: true })]).lineup.length, 0, "manual team kept");
  assert.equal(plan([member("1", [])], [user(1, { leagueId: 99, organizationId: LEGACY, active: true })]).lineup.length, 0, "manual league kept");
});

test("switching team or league follows the roles", () => {
  const moved = plan([member("1", ["role-f2", "role-mclaren"])], [user(1, { leagueId: F3, organizationId: FERRARI, active: true })]);
  assert.deepEqual(moved.lineup[0], { kind: "assign", userId: 1, driverId: 100, leagueId: F2, organizationId: MCLAREN, reason: "Liga- und Team-Rolle" });
});

test("ambiguous roles are reported, not guessed", () => {
  const result = plan([member("1", ["role-f3", "role-f2"]), member("2", ["role-ferrari", "role-mclaren", "role-f3"]), member("4", ["role-ferrari"])],
    [user(1, null), user(2, null), user(4, null)]);
  assert.equal(result.lineup.length, 0);
  assert.equal(result.issues.length, 3);
});

test("a member with a league role and no driver profile gets a new, correctly placed driver", () => {
  const result = plan([member("3", ["role-f3", "role-ferrari"], "Neuer Fahrer⁹⁹")], [user(3, null, false)]);
  assert.deepEqual(result.lineup, [{ kind: "create", userId: 3, name: "Neuer Fahrer", leagueId: F3, organizationId: FERRARI, reason: "neues Fahrerprofil aus Discord-Rollen" }]);
  assert.equal(plan([member("5", [])], [user(5, null, false)]).lineup.length, 0, "no league role: no driver profile (spectators, staff)");
});

test("names follow the server nickname and drop decorations", () => {
  assert.equal(cleanDiscordName("Alessio⁵⁷"), "Alessio");
  assert.equal(cleanDiscordName("🏎️ Max | FRL"), "Max FRL");
  assert.equal(cleanDiscordName("Jörg O’Neill-Smith"), "Jörg O’Neill-Smith");
  const result = planMemberSync({ members: new Map([["1", member("1", [], "Alessio⁵⁷")]]), users: [user(1, null)], leagueRoles, teamRoles, syncNames: true });
  assert.deepEqual(result.names[0], { userId: 1, driverId: 100, displayName: "Alessio", driverName: "Alessio", avatarUrl: null });
});

test("app roles follow linked Discord roles; unlinked roles stay; league role adds Fahrer", async () => {
  const { Role } = await import("@/domain/enums");
  const { desiredAppRoles } = await import("./member-sync-plan");
  const appRoles = new Map([["d-owner", Role.Admin], ["d-tables", Role.TableEditor], ["d-tp", Role.TeamPrincipal]]);
  assert.deepEqual(desiredAppRoles({ current: [Role.Driver], memberRoles: ["d-tables"], appRoles, hasLeagueRole: false }), [Role.TableEditor, Role.Driver]);
  assert.deepEqual(desiredAppRoles({ current: [Role.Admin, Role.SuperAdmin], memberRoles: [], appRoles, hasLeagueRole: false }), [Role.SuperAdmin], "unlinked Race-Control Staff stays, removed Inhaber goes");
  assert.deepEqual(desiredAppRoles({ current: [Role.TableEditor], memberRoles: [], appRoles, hasLeagueRole: false }), [Role.Driver], "never without a role");
  assert.deepEqual(desiredAppRoles({ current: [], memberRoles: ["role-f3"], appRoles, hasLeagueRole: true }), [Role.Driver]);
});

test("Teamchef role + team role makes the member principal of exactly that team", async () => {
  const { Role } = await import("@/domain/enums");
  const appRoles = new Map([["d-tp", Role.TeamPrincipal], ["d-ctp", Role.CoTeamPrincipal]]);
  const users: SyncUser[] = [
    { ...user(1, null, false), roles: [Role.Driver] },
    { ...user(2, null, false), roles: [Role.Driver] },
  ];
  const result = planMemberSync({
    members: new Map([["1", member("1", ["d-tp", "role-ferrari"])], ["2", member("2", ["d-ctp", "role-ferrari"])]]),
    users, leagueRoles, teamRoles, syncNames: false, appRoles,
    principals: [{ organizationId: MCLAREN, principalUserId: 9, coPrincipalUserId: null }],
  });
  assert.deepEqual(result.roles.map((change) => change.to), [[Role.TeamPrincipal, Role.Driver], [Role.CoTeamPrincipal, Role.Driver]], "unlinked Fahrer stays");
  assert.deepEqual(result.principals, [
    { organizationId: FERRARI, field: "principalUserId", userId: 1 },
    { organizationId: MCLAREN, field: "principalUserId", userId: null },
    { organizationId: FERRARI, field: "coPrincipalUserId", userId: 2 },
  ]);
  assert.equal(result.issues.length, 0, "team principals without league role are fine");
});

test("new team drivers get the next free cockpit, none when both are taken", () => {
  assert.equal(freeCockpit([]), 1);
  assert.equal(freeCockpit([1]), 2);
  assert.equal(freeCockpit([2]), 1);
  assert.equal(freeCockpit([null, 2]), 1);
  assert.equal(freeCockpit([1, 2]), null);
});
