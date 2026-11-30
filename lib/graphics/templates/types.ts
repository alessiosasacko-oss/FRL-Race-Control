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
};
export type GraphicRow = {
  position: number; name: string; teamName: string; teamColor: string;
  teamLogoDataUrl: string | null; primary: string; secondary: string;
  status?: string | null; imageDataUrl?: string | null; imageKind?: "render" | "profile"; number?: number;
  grid?: string; bestLap?: string;
};
export type ResultGraphicRenderData = {
  template?: GraphicTemplate;
  title: string; subtitle: string; leagueCode: string; seasonName: string; raceName: string;
  round?: number; circuit?: string; sessionLabel?: string; formatLabel?: string | null; draft?: boolean;
  frlLogoDataUrl: string | null;
  leaderLabel: "POLE" | "WINNER" | "LEADER" | "LEADERS" | "FASTEST LAP";
  leader: GraphicDriver | null; highlights?: GraphicDriver[];
  rows: GraphicRow[]; columnLabels?: [string, string];
};
