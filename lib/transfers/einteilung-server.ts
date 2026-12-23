import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { writeSystemAudit } from "@/lib/audit/system";
import { getPrismaClient } from "@/lib/db/prisma";
import { configuredGuildId, fetchGuildMembers } from "@/lib/discord/member-sync";
import { getDiscordGuildRoles } from "@/lib/teams/discord-roles";
import {
  EINTEILUNG_LEAGUES,
  nameKey,
  parseEinteilungHtml,
  parseEinteilungSettings,
  parseSheetLink,
  planEinteilung,
  type EinteilungLeague,
  type EinteilungSettings,
  type EinteilungSheet,
} from "./einteilung";

export class EinteilungError extends Error {}

/** Reads the ranking tab of a public Google Sheet (cell colours = league). */
export async function fetchEinteilungSheet(link: string): Promise<EinteilungSheet> {
  const parsed = parseSheetLink(link.trim());
  if (!parsed) throw new EinteilungError("Das ist kein Google-Sheet-Link.");
  if (!parsed.gid) throw new EinteilungError("Bitte den Link zum Tab „Rangliste“ einfügen (er enthält gid=…).");
  const response = await fetch(`https://docs.google.com/spreadsheets/d/${parsed.id}/htmlview/sheet?headers=false&gid=${parsed.gid}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new EinteilungError("Die Tabelle konnte nicht gelesen werden. Ist sie für „Jeder mit dem Link“ freigegeben?");
  const sheet = parseEinteilungHtml(await response.text());
  if (sheet.legend.length === 0) throw new EinteilungError("Keine Farb-Legende (F1–F7 mit „x – y Mio“) gefunden. Ist es der Tab „Rangliste“?");
  if (sheet.rows.length === 0) throw new EinteilungError("Keine Fahrer in der Tabelle gefunden.");
  return sheet;
}

async function guildSettingsRow() {
  return getPrismaClient().discordGuildSettings.findFirst({ where: { enabled: true }, orderBy: { id: "asc" }, select: { id: true, einteilungSettings: true } });
}

/** Stored settings; leagues without stored roles fall back to the league's linked Discord role. */
export async function loadEinteilungSettings(): Promise<{ settings: EinteilungSettings; stored: boolean; guildConfigured: boolean }> {
  const [row, leagues] = await Promise.all([
    guildSettingsRow(),
    getPrismaClient().league.findMany({ where: { code: { in: [...EINTEILUNG_LEAGUES] } }, select: { code: true, discordRoleId: true } }),
  ]);
  const stored = row?.einteilungSettings != null;
  const settings = parseEinteilungSettings(row?.einteilungSettings ?? null);
  if (!stored) {
    for (const league of leagues) {
      if (league.discordRoleId && EINTEILUNG_LEAGUES.includes(league.code as EinteilungLeague)) settings.leagueRoles[league.code as EinteilungLeague] = [league.discordRoleId];
    }
  }
  return { settings, stored, guildConfigured: Boolean(row) };
}

export async function saveEinteilungSettings(value: unknown, actorId: number): Promise<void> {
  const row = await guildSettingsRow();
  if (!row) throw new EinteilungError("Kein Discord-Server eingerichtet.");
  const settings = parseEinteilungSettings(value);
  const prisma = getPrismaClient();
  await prisma.discordGuildSettings.update({ where: { id: row.id }, data: { einteilungSettings: settings as unknown as Prisma.InputJsonValue } });
  await writeSystemAudit(prisma, { actorId, action: "EINTEILUNG_SETTINGS_UPDATED", entityType: "DiscordGuildSettings", entityId: row.id, metadata: settings as unknown as Prisma.InputJsonValue });
}

export type EinteilungPreviewRow = {
  key: string;
  gamertag: string;
  name: string;
  league: EinteilungLeague | null;
  averageMs: number | null;
  marketValueEuro: number | null;
  discordId: string | null;
  discordName: string | null;
  addRoles: string[];
  removeRoles: string[];
  nickname: { from: string; to: string } | null;
  warning: string | null;
  driverId: number | null;
  driverName: string | null;
  driverLeague: string | null;
  currentValueEuro: number | null;
};

export type EinteilungPreview = {
  rows: EinteilungPreviewRow[];
  legend: EinteilungSheet["legend"];
  roles: Array<{ id: string; name: string; color: string | null }>;
  discordAvailable: boolean;
  discordError: string | null;
};

async function buildPlan(link: string) {
  const prisma = getPrismaClient();
  const [sheet, { settings }, drivers] = await Promise.all([
    fetchEinteilungSheet(link),
    loadEinteilungSettings(),
    prisma.driver.findMany({
      where: { active: true },
      select: { id: true, name: true, eaName: true, marketValueEuro: true, league: { select: { code: true } }, user: { select: { discordId: true } } },
    }),
  ]);
  let members: Awaited<ReturnType<typeof fetchGuildMembers>> | null = null;
  let discordError: string | null = null;
  try {
    members = await fetchGuildMembers();
  } catch (error: unknown) {
    discordError = error instanceof Error && error.message === "DISCORD_MEMBERS_INTENT_MISSING"
      ? "Der Bot darf die Mitgliederliste nicht lesen (Server Members Intent fehlt)."
      : "Discord ist gerade nicht erreichbar – Marktwerte gehen trotzdem.";
  }
  const plan = planEinteilung(sheet.rows, members ? [...members.values()] : [], settings);

  const byDiscord = new Map(drivers.flatMap((driver) => driver.user?.discordId ? [[driver.user.discordId, driver] as const] : []));
  const byName = new Map<string, typeof drivers>();
  for (const driver of drivers) {
    for (const key of new Set([nameKey(driver.name), driver.eaName ? nameKey(driver.eaName) : ""].filter(Boolean))) {
      byName.set(key, [...(byName.get(key) ?? []), driver]);
    }
  }
  const used = new Map<number, number>();
  const rows: EinteilungPreviewRow[] = plan.map((row, index) => {
    const named = byName.get(nameKey(row.name)) ?? [];
    const driver = (row.discordId ? byDiscord.get(row.discordId) : undefined) ?? (named.length === 1 ? named[0] : undefined);
    if (driver) used.set(driver.id, (used.get(driver.id) ?? 0) + 1);
    return {
      key: `${index}:${nameKey(row.name)}`,
      gamertag: row.gamertag,
      name: row.name,
      league: row.league,
      averageMs: row.averageMs,
      marketValueEuro: row.marketValueEuro,
      discordId: row.discordId,
      discordName: row.discordName,
      addRoles: row.addRoles,
      removeRoles: row.removeRoles,
      nickname: row.nickname,
      warning: row.warning,
      driverId: driver?.id ?? null,
      driverName: driver?.name ?? null,
      driverLeague: driver?.league?.code ?? null,
      currentValueEuro: driver?.marketValueEuro == null ? null : Number(driver.marketValueEuro),
    };
  });
  // The same driver twice in the sheet: do not guess which value is right.
  for (const row of rows) {
    if (row.driverId && (used.get(row.driverId) ?? 0) > 1) {
      row.warning = row.warning ?? "Fahrer steht mehrfach in der Tabelle";
      row.driverId = null;
    }
  }
  return { sheet, rows, members, discordAvailable: members !== null, discordError };
}

export async function getEinteilungPreview(link: string): Promise<EinteilungPreview> {
  const plan = await buildPlan(link);
  const roles = plan.discordAvailable ? (await getDiscordGuildRoles()) ?? [] : [];
  return { rows: plan.rows, legend: plan.sheet.legend, roles, discordAvailable: plan.discordAvailable, discordError: plan.discordError };
}

/** Sets Driver.marketValueEuro for every matched row (values of 0 or empty are skipped). */
export async function applyEinteilungMarketValues(link: string, keys: readonly string[], actorId: number): Promise<{ changed: number }> {
  const { rows } = await buildPlan(link);
  const wanted = new Set(keys);
  const updates = rows.filter((row) => wanted.has(row.key) && row.driverId && row.marketValueEuro && row.marketValueEuro > 0 && row.currentValueEuro !== row.marketValueEuro);
  const prisma = getPrismaClient();
  await prisma.$transaction(async (transaction) => {
    for (const row of updates) {
      await transaction.driver.update({ where: { id: row.driverId! }, data: { marketValueEuro: BigInt(row.marketValueEuro!) } });
    }
    await writeSystemAudit(transaction, { actorId, action: "EINTEILUNG_MARKET_VALUES_APPLIED", entityType: "Driver", metadata: { changed: updates.length } });
  });
  return { changed: updates.length };
}

const DISCORD_API = "https://discord.com/api/v10";

async function patchMember(guildId: string, discordId: string, token: string, body: Record<string, unknown>): Promise<number> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const response = await fetch(`${DISCORD_API}/guilds/${guildId}/members/${discordId}`, {
      method: "PATCH",
      headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json", "X-Audit-Log-Reason": encodeURIComponent("FRL Einteilung") },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 429) {
      const retry = Number(((await response.json().catch(() => null)) as { retry_after?: number } | null)?.retry_after ?? 1);
      await new Promise((resolve) => setTimeout(resolve, Math.min(10, Math.max(0.2, retry)) * 1000));
      continue;
    }
    return response.status;
  }
  return 429;
}

export type EinteilungDiscordResult = { key: string; ok: boolean; message: string | null };

/**
 * Gives the selected rows their roles and nickname. The plan is computed again
 * on the server (from the sheet and the live Discord roles), never taken from
 * the browser. Called in small batches because Discord limits member edits.
 */
export async function applyEinteilungDiscord(link: string, keys: readonly string[], actorId: number): Promise<EinteilungDiscordResult[]> {
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  const guildId = await configuredGuildId();
  if (!token || !guildId) throw new EinteilungError("Der Discord-Bot ist nicht eingerichtet.");
  const plan = await buildPlan(link);
  const members = plan.members;
  if (!members) throw new EinteilungError(plan.discordError ?? "Discord ist nicht erreichbar.");
  const wanted = new Set(keys);
  const results: EinteilungDiscordResult[] = [];
  for (const row of plan.rows) {
    if (!wanted.has(row.key)) continue;
    const member = row.discordId ? members.get(row.discordId) : undefined;
    if (!member) {
      results.push({ key: row.key, ok: false, message: "Nicht auf dem Discord-Server gefunden" });
      continue;
    }
    const roleChange = row.addRoles.length > 0 || row.removeRoles.length > 0;
    if (!roleChange && !row.nickname) {
      results.push({ key: row.key, ok: true, message: "schon aktuell" });
      continue;
    }
    const roles = [...new Set([...member.roles.filter((role) => !row.removeRoles.includes(role)), ...row.addRoles])];
    const body: Record<string, unknown> = {};
    if (roleChange) body.roles = roles;
    if (row.nickname) body.nick = row.nickname.to;
    let status = await patchMember(guildId, member.discordId, token, body);
    let message: string | null = null;
    if (status === 403 && row.nickname && roleChange) {
      // Nickname of the server owner or a higher member cannot be changed: still give the roles.
      status = await patchMember(guildId, member.discordId, token, { roles });
      message = status < 300 ? "Rollen gesetzt, Name durfte der Bot nicht ändern" : null;
    }
    if (status >= 300) message = status === 403 ? "Bot darf das nicht (Rolle des Bots muss über den Liga-Rollen stehen)" : `Discord-Fehler ${status}`;
    results.push({ key: row.key, ok: status < 300, message });
  }
  await writeSystemAudit(getPrismaClient(), {
    actorId,
    action: "EINTEILUNG_DISCORD_APPLIED",
    entityType: "DiscordGuildSettings",
    metadata: { members: results.length, failed: results.filter((result) => !result.ok).length },
  });
  return results;
}
