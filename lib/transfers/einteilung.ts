// Einteilung & Marktwerte (pure, no database): reads the ranking sheet,
// matches the rows to Discord members and plans role and nickname changes.

export const EINTEILUNG_LEAGUES = ["F1", "F2", "F3", "F4", "F5", "F6", "F7"] as const;
export type EinteilungLeague = (typeof EINTEILUNG_LEAGUES)[number];

export type EinteilungRow = {
  /** Gamertag as written in the sheet, e.g. "Julian Vettel [F1]". */
  gamertag: string;
  /** Name without bracket tags. */
  name: string;
  /** League the driver is assigned to (from the row colour), null = not assigned. */
  league: EinteilungLeague | null;
  /** Average lap time in ms. */
  averageMs: number | null;
  /** Market value in euro. */
  marketValueEuro: number | null;
};

export type EinteilungSheet = { rows: EinteilungRow[]; legend: Array<{ color: string; league: EinteilungLeague; count: number | null; range: string }> };

export type EinteilungSettings = {
  /** Roles every driver of a league gets. */
  leagueRoles: Record<EinteilungLeague, string[]>;
  /** Roles everyone with a league gets (e.g. Fahrerlizenz). */
  everyoneRoles: string[];
  /** Take away the roles of the other leagues. */
  removeOtherLeagueRoles: boolean;
  /** Put the new [Fx] into the Discord nickname. */
  updateNicknames: boolean;
};

export const DEFAULT_EINTEILUNG_SETTINGS: EinteilungSettings = {
  leagueRoles: { F1: [], F2: [], F3: [], F4: [], F5: [], F6: [], F7: [] },
  everyoneRoles: [],
  removeOtherLeagueRoles: true,
  updateNicknames: true,
};

export function parseEinteilungSettings(value: unknown): EinteilungSettings {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const ids = (list: unknown) => Array.isArray(list) ? [...new Set(list.filter((id): id is string => typeof id === "string" && /^\d{5,25}$/.test(id)))] : [];
  const leagueRaw = raw.leagueRoles && typeof raw.leagueRoles === "object" ? raw.leagueRoles as Record<string, unknown> : {};
  return {
    leagueRoles: Object.fromEntries(EINTEILUNG_LEAGUES.map((league) => [league, ids(leagueRaw[league])])) as Record<EinteilungLeague, string[]>,
    everyoneRoles: ids(raw.everyoneRoles),
    removeOtherLeagueRoles: raw.removeOtherLeagueRoles !== false,
    updateNicknames: raw.updateNicknames !== false,
  };
}

/** Name for matching: no accents, no [tags], lower case letters and digits only. */
export function nameKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function stripTags(name: string): string {
  return name.replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
}

/** "https://docs.google.com/spreadsheets/d/<id>/edit?gid=<gid>" → id and gid. */
export function parseSheetLink(link: string): { id: string; gid: string | null } | null {
  const id = link.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/)?.[1];
  if (!id) return null;
  const gid = link.match(/[?#&]gid=(\d+)/)?.[1] ?? null;
  return { id, gid };
}

function decodeHtml(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, " ")
    .trim();
}

function number(text: string): number | null {
  const cleaned = text.replace(/\./g, "").replace(",", ".").replace(/[^0-9.-]/g, "");
  if (!cleaned) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

/**
 * Reads the published HTML of the ranking sheet ("htmlview"). The league of a
 * driver is the background colour of the gamertag cell; the legend (coloured
 * cell with a count next to "x - y Mio") gives the colours F1, F2, … in order.
 * Columns: Gamertag | Durchschnitt | Marktwert (Mio.).
 */
export function parseEinteilungHtml(html: string): EinteilungSheet {
  const background = new Map<string, string>();
  for (const match of html.matchAll(/\.(s\d+)\s*\{([^}]*)\}/g)) {
    const color = match[2].match(/background-color:\s*(#[0-9a-fA-F]{6})/)?.[1]?.toLowerCase();
    if (color) background.set(match[1], color);
  }
  const table = (html.match(/<tr[\s\S]*?<\/tr>/g) ?? []).map((row) =>
    (row.match(/<td[^>]*>[\s\S]*?<\/td>/g) ?? []).map((cell) => ({ color: background.get(cell.match(/class="([^"]*)"/)?.[1] ?? "") ?? null, text: decodeHtml(cell) })),
  );

  // Legend: a coloured cell whose right neighbour mentions "Mio".
  const legend: EinteilungSheet["legend"] = [];
  for (const cells of table) {
    cells.forEach((cell, index) => {
      const next = cells[index + 1];
      if (index === 0 || !cell.color || cell.color === "#ffffff" || !next || !/mio/i.test(next.text)) return;
      if (legend.some((entry) => entry.color === cell.color) || legend.length >= EINTEILUNG_LEAGUES.length) return;
      legend.push({ color: cell.color, league: EINTEILUNG_LEAGUES[legend.length], count: number(cell.text), range: next.text });
    });
  }
  const leagueByColor = new Map(legend.map((entry) => [entry.color, entry.league]));

  const header = table.findIndex((cells) => /gamertag/i.test(cells[0]?.text ?? ""));
  const rows: EinteilungRow[] = [];
  for (const cells of table.slice(header + 1)) {
    const gamertag = cells[0]?.text ?? "";
    if (!gamertag || /gamertag/i.test(gamertag)) continue;
    // "Klaus Tentakel F1!!!" → "Klaus Tentakel"
    const name = stripTags(gamertag).replace(/!+$/, "").replace(/\s+F\d+$/i, "").trim();
    if (!name) continue;
    const mio = number(cells[2]?.text ?? "");
    rows.push({
      gamertag,
      name,
      league: cells[0].color ? leagueByColor.get(cells[0].color) ?? null : null,
      averageMs: number(cells[1]?.text ?? ""),
      marketValueEuro: mio === null ? null : Math.round(mio * 1_000_000),
    });
  }
  return { rows, legend };
}

export type EinteilungMember = { discordId: string; nickname: string | null; globalName: string | null; username: string; roles: readonly string[] };

export type EinteilungPlanRow = EinteilungRow & {
  discordId: string | null;
  discordName: string | null;
  addRoles: string[];
  removeRoles: string[];
  nickname: { from: string; to: string } | null;
  /** Something the bot cannot do, e.g. nickname too long. */
  warning: string | null;
};

function memberName(member: EinteilungMember): string {
  return member.nickname ?? member.globalName ?? member.username;
}

/** New nickname with the league tag: "[F3/TC]" → "[F2/TC]", no tag → " [F2]" appended. */
export function nicknameWithLeague(current: string, league: EinteilungLeague): string {
  if (/\[F\d+(?=[\]/])/i.test(current)) return current.replace(/\[F\d+(?=[\]/])/i, `[${league}`);
  return `${current.trim()} [${league}]`;
}

/** Discord member for every row (by name without tags) and the role/nickname changes. */
export function planEinteilung(rows: EinteilungRow[], members: EinteilungMember[], settings: EinteilungSettings): EinteilungPlanRow[] {
  const byKey = new Map<string, EinteilungMember[]>();
  for (const member of members) {
    for (const key of new Set([memberName(member), member.globalName ?? "", member.username].map(nameKey).filter(Boolean))) {
      byKey.set(key, [...(byKey.get(key) ?? []), member]);
    }
  }
  const leagueRoleIds = new Set(EINTEILUNG_LEAGUES.flatMap((league) => settings.leagueRoles[league]));
  const planned = rows.map((row) => {
    const candidates = byKey.get(nameKey(row.name)) ?? [];
    const member = candidates.length === 1 ? candidates[0] : null;
    const base = { ...row, discordId: member?.discordId ?? null, discordName: member ? memberName(member) : null, addRoles: [] as string[], removeRoles: [] as string[], nickname: null, warning: candidates.length > 1 ? "Mehrere Discord-Mitglieder mit diesem Namen" : null };
    if (!member || !row.league) return base;
    const wanted = new Set([...settings.leagueRoles[row.league], ...settings.everyoneRoles]);
    const has = new Set(member.roles);
    const addRoles = [...wanted].filter((role) => !has.has(role));
    const removeRoles = settings.removeOtherLeagueRoles ? [...has].filter((role) => leagueRoleIds.has(role) && !wanted.has(role)) : [];
    let nickname: EinteilungPlanRow["nickname"] = null;
    let warning: string | null = null;
    if (settings.updateNicknames) {
      const from = memberName(member);
      const to = nicknameWithLeague(from, row.league);
      if (to !== from) {
        if (to.length > 32) warning = "Neuer Discord-Name wäre länger als 32 Zeichen";
        else nickname = { from, to };
      }
    }
    return { ...base, addRoles, removeRoles, nickname, warning };
  });
  // Same member twice in the sheet: same league → the first row does it; different leagues → nothing, ask.
  const byMember = new Map<string, EinteilungPlanRow[]>();
  for (const row of planned) if (row.discordId) byMember.set(row.discordId, [...(byMember.get(row.discordId) ?? []), row]);
  for (const group of byMember.values()) {
    if (group.length < 2) continue;
    const sameLeague = group.every((row) => row.league === group[0].league);
    group.forEach((row, index) => {
      if (sameLeague && index === 0) return;
      row.addRoles = [];
      row.removeRoles = [];
      row.nickname = null;
      row.warning = sameLeague ? "Doppelt in der Tabelle (erste Zeile zählt)" : "Doppelt in der Tabelle mit verschiedenen Ligen – bitte klären";
    });
  }
  return planned;
}
