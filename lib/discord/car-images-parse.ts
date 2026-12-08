/**
 * Car-image channel: one message per team, the team written in the text
 * (or as role mention / file name) and the car picture attached.
 * Pure helpers – no Discord or database access.
 */

export type CarTeam = { id: number; name: string; shortName: string; discordRoleId: string | null };
export type CarAttachment = { id: string; filename: string; url: string; content_type?: string | null; size?: number };
export type CarMessage = { id: string; content?: string; attachments?: CarAttachment[] };
export type CarPick = { organizationId: number; sourceId: string; messageId: string; url: string; filename: string; size: number | null };
export type CarIssue = { discordName: string; message: string };

const IMAGE_TYPE = /^image\/(png|jpeg|webp)$/i;
const IMAGE_FILE = /\.(png|jpe?g|webp)$/i;

export function isCarImage(attachment: CarAttachment): boolean {
  return attachment.content_type ? IMAGE_TYPE.test(attachment.content_type) : IMAGE_FILE.test(attachment.filename);
}

/** Lower case, no accents, words separated by single spaces. */
export function carKey(value: string): string {
  return value.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Channel names that hold the car pictures, e.g. "team-autos", "autobilder", "liveries". */
export function isCarChannelName(name: string): boolean {
  const key = name.toLowerCase();
  return /autobild|(^|[-_])autos?($|[-_])|fahrzeug|liver(y|ies)|lackierung|(^|[-_])cars?($|[-_])/.test(key);
}

/**
 * Teams named in a text. Role mentions win; otherwise the full name or the
 * short name (3+ letters, so "am" in a sentence never matches) as whole words.
 * A name inside a longer hit ("Red Bull" in "Red Bull Racing") is dropped.
 */
export function matchCarTeams(text: string, teams: CarTeam[]): CarTeam[] {
  const roles = new Set([...text.matchAll(/<@&(\d+)>/g)].map((match) => match[1]));
  const byRole = teams.filter((team) => team.discordRoleId && roles.has(team.discordRoleId));
  if (byRole.length) return byRole;
  const haystack = ` ${carKey(text.replace(/<[@#][!&]?\d+>/g, " "))} `;
  const hits = teams.filter((team) => {
    const names = [carKey(team.name), carKey(team.shortName)].filter((name, index) => name && (index === 0 || name.length >= 3));
    return names.some((name) => haystack.includes(` ${name} `));
  });
  return hits.filter((team) => !hits.some((other) => other !== team && carKey(other.name).length > carKey(team.name).length && ` ${carKey(other.name)} `.includes(` ${carKey(team.name)} `)));
}

const fileStem = (filename: string) => filename.replace(/\.[a-z0-9]+$/i, "");

/**
 * The newest car picture per team. Messages come newest first, so a new post
 * replaces the old picture. A message names one team for all its pictures;
 * with no or several teams in the text, each file name is tried instead.
 */
export function pickCarImages(messages: CarMessage[], teams: CarTeam[]): { picks: CarPick[]; issues: CarIssue[] } {
  const picks = new Map<number, CarPick>();
  const issues: CarIssue[] = [];
  for (const message of messages) {
    const images = (message.attachments ?? []).filter(isCarImage);
    if (!images.length) continue;
    const content = message.content ?? "";
    const named = matchCarTeams(content, teams);
    const pairs: Array<[CarTeam, CarAttachment]> = [];
    if (named.length === 1) {
      pairs.push([named[0], images[0]]);
    } else {
      for (const image of images) {
        const byFile = matchCarTeams(fileStem(image.filename).replace(/[_-]+/g, " "), teams);
        if (byFile.length === 1) pairs.push([byFile[0], image]);
      }
      if (!pairs.length) {
        const snippet = content.trim().slice(0, 40) || images[0].filename;
        issues.push({
          discordName: "Autobilder",
          message: named.length > 1
            ? `„${snippet}“: mehrere Teams in einer Nachricht – bitte ein Team pro Nachricht oder den Teamnamen als Dateinamen`
            : `„${snippet}“: kein Team erkannt – Teamnamen in die Nachricht schreiben`,
        });
      }
    }
    for (const [team, image] of pairs) {
      if (picks.has(team.id)) continue;
      picks.set(team.id, { organizationId: team.id, sourceId: image.id, messageId: message.id, url: image.url, filename: image.filename, size: image.size ?? null });
    }
  }
  return { picks: [...picks.values()], issues };
}

/** Pictures uploaded in Team-Verwaltung are stored as "upload:<ms>". */
export const uploadSourceId = (at: Date) => `upload:${at.getTime()}`;

/** When a Discord message was sent (from its snowflake id). */
export function discordMessageTime(id: string): number {
  try {
    return Number((BigInt(id) >> BigInt(22)) + BigInt(1420070400000));
  } catch {
    return 0;
  }
}

/** A Discord post replaces the current picture unless it is the same file or older than a manual upload. */
export function carPickReplaces(currentSourceId: string | null, pick: Pick<CarPick, "sourceId" | "messageId">): boolean {
  if (currentSourceId === pick.sourceId) return false;
  const upload = /^upload:(\d+)$/.exec(currentSourceId ?? "");
  return !upload || discordMessageTime(pick.messageId) > Number(upload[1]);
}
