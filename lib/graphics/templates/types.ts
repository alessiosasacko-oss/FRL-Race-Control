import type { GraphicTemplate } from "./catalog";

export type GraphicDriver = {
  name: string; number: number; teamName: string; teamColor: string;
  teamLogoDataUrl: string | null; imageDataUrl: string | null;
  imageKind?: "render" | "profile";
  /** Optional second render shown next to the first one (Team-WM: driver seat 2). */
  secondaryImageDataUrl?: string | null;
  /** Large backdrop label in the portrait; defaults to the car number. */
  badge?: string;
  position?: number; primary?: string;
  /** Extra line under the name, e.g. "208 PUNKTE · 4 SIEGE". */
  detail?: string;
  /** Team-WM leaders: the names of the two seat drivers shown on the card. */
  lineupNames?: string[];
};
export type GraphicRow = {
  position: number; name: string; teamName: string; teamColor: string;
  teamLogoDataUrl: string | null; primary: string; secondary: string;
  status?: string | null; imageDataUrl?: string | null; imageKind?: "render" | "profile"; number?: number;
  grid?: string; bestLap?: string;
  /** Places gained (+) or lost (−): race = grid → finish, standings = since last round. */
  change?: number | null;
  /** Time penalty label, e.g. "+5 SEK". */
  penalty?: string | null;
  /** Points scored in this session, e.g. "+25". */
  points?: string | null;
  laps?: string | null;
  /** Fastest lap of the session (shown in purple). */
  fastest?: boolean;
  /** Standings: points, interval and gap. */
  interval?: string;
  gap?: string;
  /** Standings: values matching `statColumns`. Qualifying: Q1/Q2/Q3 times. */
  stats?: string[];
  /** Penalty points received in this session. */
  licensePoints?: number;
};
export type ResultGraphicRenderData = {
  template?: GraphicTemplate;
  title: string; subtitle: string; leagueCode: string; seasonName: string; raceName: string;
  round?: number; circuit?: string; sessionLabel?: string; formatLabel?: string | null; draft?: boolean;
  frlLogoDataUrl: string | null;
  leaderLabel: "POLE" | "WINNER" | "LEADER" | "LEADERS" | "FASTEST LAP" | "FASTEST";
  leader: GraphicDriver | null; highlights?: GraphicDriver[];
  rows: GraphicRow[]; columnLabels?: [string, string];
  /** League accent color (F1 … F6). */
  accentColor?: string;
  /** Column headers for `GraphicRow.stats`. */
  statColumns?: readonly string[];
  /** Footer line, e.g. fastest lap of the race. */
  footer?: { label: string; name: string; value: string } | null;
};
