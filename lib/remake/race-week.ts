/** Calendar week of one round: the first and last league start (all leagues race the same rounds). */
export type RaceWeek = { from: string; to: string };

export function raceWeek(base: Date, leagueStarts: readonly Date[]): RaceWeek {
  const times = (leagueStarts.length ? leagueStarts : [base]).map((date) => date.getTime());
  return { from: new Date(Math.min(...times)).toISOString(), to: new Date(Math.max(...times)).toISOString() };
}

const dayMonth = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", timeZone: "Europe/Berlin" });

/** "22.12." for one day, "22.12.–26.12." when the leagues race on several days. */
export function formatRaceWeek(week: RaceWeek): string {
  const from = dayMonth.format(new Date(week.from));
  const to = dayMonth.format(new Date(week.to));
  return from === to ? from : `${from}–${to}`;
}

/** Poster round label: R01, R10 … with the slashed zero of the season graphics. */
export function posterRound(position: number): string {
  return `R${String(position).padStart(2, "0").replaceAll("0", "Ø")}`;
}
