import { Role } from "@/domain/enums";

/**
 * Pure helpers for linking Discord roles by name and for provisioning members
 * from Discord (no I/O, fully testable).
 */

export type DiscordRoleOption = { id: string; name: string };

/** The current F1 grid as FRL teams (name, short name, colour). */
export const DEFAULT_FRL_TEAMS = [
  { name: "McLaren", shortName: "MCL", color: "#FF8000", aliases: ["mclaren"] },
  { name: "Ferrari", shortName: "FER", color: "#E8002D", aliases: ["ferrari", "scuderia"] },
  { name: "Mercedes", shortName: "MER", color: "#27F4D2", aliases: ["mercedes", "amg"] },
  { name: "Red Bull Racing", shortName: "RBR", color: "#3671C6", aliases: ["red bull", "redbull", "rbr"] },
  { name: "Racing Bulls", shortName: "RB", color: "#6692FF", aliases: ["racing bulls", "visa cash app", "vcarb"] },
  { name: "Williams", shortName: "WIL", color: "#64C4FF", aliases: ["williams"] },
  { name: "Alpine", shortName: "ALP", color: "#0093CC", aliases: ["alpine"] },
  { name: "Audi", shortName: "AUD", color: "#FF2D00", aliases: ["audi", "sauber", "kick sauber"] },
  { name: "Haas", shortName: "HAA", color: "#B6BABD", aliases: ["haas"] },
  { name: "Aston Martin", shortName: "AMR", color: "#229971", aliases: ["aston martin", "aston"] },
  { name: "Cadillac", shortName: "CAD", color: "#C9A227", aliases: ["cadillac"] },
] as const;

const normalize = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const APP_ROLE_NAMES: Array<[Role, string[]]> = [
  [Role.CoOwner, ["co inhaber", "co owner", "coowner", "co leitung"]],
  [Role.Admin, ["inhaber", "owner", "leitung", "founder", "gründer"]],
  [Role.SuperAdmin, ["race control staff", "race control", "racecontrol", "rc staff", "staff"]],
  [Role.TableEditor, ["tabellen", "tabelle", "tables", "ergebnisse", "results"]],
  [Role.CoTeamPrincipal, ["co teamchef", "co teamleiter", "co team principal", "co tp"]],
  [Role.TeamPrincipal, ["teamchef", "teamleiter", "team principal", "tp"]],
  [Role.Driver, ["fahrer", "driver", "stammfahrer"]],
];

/** League role by series number: "F2", "FRL F2", "Formel 2", "F 2 Fahrer" … */
export function matchLeagueRole(code: string, roles: readonly DiscordRoleOption[]): string | null {
  const series = /F\s*(\d)/i.exec(code)?.[1];
  if (!series) return roles.find((role) => normalize(role.name) === normalize(code))?.id ?? null;
  const patterns = [new RegExp(`^(frl )?f ?${series}$`), new RegExp(`^formel ${series}$`), new RegExp(`^(frl )?f ?${series}\\b`), new RegExp(`\\bf ?${series}$`)];
  for (const pattern of patterns) {
    const hit = roles.find((role) => pattern.test(normalize(role.name)));
    if (hit) return hit.id;
  }
  return null;
}

/** Team role: exact name or short name first, then a known alias inside the role name. */
export function matchTeamRole(team: { name: string; shortName: string }, roles: readonly DiscordRoleOption[]): string | null {
  const name = normalize(team.name);
  const exact = roles.find((role) => [name, normalize(team.shortName)].includes(normalize(role.name)));
  if (exact) return exact.id;
  const known = DEFAULT_FRL_TEAMS.find((candidate) => normalize(candidate.name) === name || candidate.aliases.some((alias) => name.includes(alias)));
  const aliases = known ? [...known.aliases, normalize(known.name)] : [name];
  // Avoid "Red Bull" swallowing "Racing Bulls" and vice versa: the longest alias wins.
  const hits = roles
    .map((role) => ({ role, alias: aliases.filter((alias) => ` ${normalize(role.name)} `.includes(` ${alias} `)).sort((a, b) => b.length - a.length)[0] }))
    .filter((hit) => hit.alias && !(known?.name === "Red Bull Racing" && normalize(hit.role.name).includes("racing bulls")));
  return hits[0]?.role.id ?? null;
}

export function matchAppRole(role: Role, roles: readonly DiscordRoleOption[]): string | null {
  const names = APP_ROLE_NAMES.find(([candidate]) => candidate === role)?.[1] ?? [];
  for (const name of names) {
    const hit = roles.find((option) => normalize(option.name) === name);
    if (hit) return hit.id;
  }
  return null;
}

/**
 * Discord members who should get an app account before they ever log in: everyone
 * with a league role or a linked app role. Accounts are bound on their first login.
 */
export function membersToProvision<M extends { discordId: string; roles: readonly string[] }>(input: {
  members: Iterable<M>;
  knownDiscordIds: ReadonlySet<string>;
  leagueRoleIds: ReadonlySet<string>;
  appRoleIds: ReadonlySet<string>;
}): M[] {
  const result: M[] = [];
  for (const member of input.members) {
    if (input.knownDiscordIds.has(member.discordId)) continue;
    if (member.roles.some((role) => input.leagueRoleIds.has(role) || input.appRoleIds.has(role))) result.push(member);
  }
  return result;
}
