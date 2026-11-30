import { DiscordChannelPurpose, ResultGraphicType, ResultSession } from "@/domain/enums";
import type { GraphicTemplate } from "./templates/catalog";

/** Everything the media package of one league and race weekend can contain, in posting order. */
export type MediaItem = {
  type: GraphicTemplate;
  label: string;
  session: ResultSession;
  purpose: DiscordChannelPurpose;
  /** Pre-selected in the panel (the starting grid needs complete grid data, so it is optional). */
  defaultSelected: boolean;
};

const ITEMS: readonly MediaItem[] = [
  { type: ResultGraphicType.QualifyingClassification, label: "Quali-Ergebnis", session: ResultSession.Qualifying, purpose: DiscordChannelPurpose.QualifyingResults, defaultSelected: true },
  { type: "POLE", label: "Pole Position", session: ResultSession.Qualifying, purpose: DiscordChannelPurpose.QualifyingResults, defaultSelected: true },
  { type: "FRONT_ROW", label: "Front Row", session: ResultSession.Qualifying, purpose: DiscordChannelPurpose.QualifyingResults, defaultSelected: true },
  { type: ResultGraphicType.RaceClassification, label: "Rennergebnis", session: ResultSession.Race, purpose: DiscordChannelPurpose.RaceResults, defaultSelected: true },
  { type: "WINNER", label: "Sieger", session: ResultSession.Race, purpose: DiscordChannelPurpose.RaceResults, defaultSelected: true },
  { type: "FASTEST_LAP", label: "Fastest Lap", session: ResultSession.Race, purpose: DiscordChannelPurpose.RaceResults, defaultSelected: true },
  { type: "PODIUM", label: "Podium", session: ResultSession.Race, purpose: DiscordChannelPurpose.RaceResults, defaultSelected: true },
  { type: "GRID", label: "Startaufstellung", session: ResultSession.Race, purpose: DiscordChannelPurpose.RaceResults, defaultSelected: false },
  { type: ResultGraphicType.DriverChampionship, label: "Fahrer-WM", session: ResultSession.Race, purpose: DiscordChannelPurpose.DriverStandings, defaultSelected: true },
  { type: ResultGraphicType.ConstructorChampionship, label: "Team-WM", session: ResultSession.Race, purpose: DiscordChannelPurpose.TeamStandings, defaultSelected: true },
];

/** Media items available once the given sessions are published. */
export function mediaItemsForSessions(published: readonly ResultSession[]): MediaItem[] {
  const sessions = new Set(published);
  return ITEMS.filter((item) => sessions.has(item.session));
}

export function mediaItem(type: string): MediaItem | null {
  return ITEMS.find((item) => item.type === type) ?? null;
}

const slugs: Record<string, string> = {
  QUALIFYING_CLASSIFICATION: "quali", POLE: "pole", FRONT_ROW: "front-row", RACE_CLASSIFICATION: "rennergebnis",
  WINNER: "sieger", FASTEST_LAP: "fastest-lap", PODIUM: "podium", GRID: "startaufstellung",
  DRIVER_CHAMPIONSHIP: "fahrer-wm", CONSTRUCTOR_CHAMPIONSHIP: "team-wm", GLOBAL_TCWM: "gesamt-tcwm",
};

/** File name sorted by posting order, e.g. "F2-R01-04-rennergebnis.png". */
export function mediaFileName(input: { leagueCode: string; round: number; type: string }) {
  const index = ITEMS.findIndex((item) => item.type === input.type);
  const order = index >= 0 ? String(index + 1).padStart(2, "0") : "99";
  const league = input.leagueCode.replace(/[^A-Za-z0-9]+/g, "").toUpperCase() || "FRL";
  return `${league}-R${String(input.round).padStart(2, "0")}-${order}-${slugs[input.type] ?? input.type.toLowerCase()}.png`;
}

/** Discord message text above the image. */
export function mediaCaption(input: { leagueCode: string; raceName: string; round: number; label: string }) {
  return `**${input.leagueCode} · R${String(input.round).padStart(2, "0")} · ${input.raceName}** — ${input.label}`;
}
