import { barShares, type H2HDriverStats, type H2HDuel } from "@/lib/h2h/compute";

type Row = { label: string; a: number | null; b: number | null; lowerIsBetter?: boolean; format?: (value: number) => string };

const decimal = (value: number) => value.toLocaleString("de-DE", { maximumFractionDigits: 1 });

export function h2hRows(a: H2HDriverStats, b: H2HDriverStats, race: H2HDuel, quali: H2HDuel, compact = false): Row[] {
  const rows: Row[] = [
    { label: "Punkte", a: a.points, b: b.points, format: decimal },
    { label: "Siege", a: a.wins, b: b.wins },
    { label: "Podien", a: a.podiums, b: b.podiums },
    { label: "Quali-Duell", a: quali.a, b: quali.b },
    { label: "Renn-Duell", a: race.a, b: race.b },
  ];
  if (compact) return rows;
  return [
    ...rows.slice(0, 3),
    { label: "Poles", a: a.poles, b: b.poles },
    { label: "Schnellste Runden", a: a.fastestLaps, b: b.fastestLaps },
    { label: "Ø Zielplatz", a: a.avgFinish, b: b.avgFinish, lowerIsBetter: true, format: decimal },
    { label: "Ausfälle", a: a.dnfs, b: b.dnfs },
    ...rows.slice(3),
  ];
}

/** Mirrored bars: each driver in their team colour (left defaults to FRL blue). */
export default function H2HBars({ rows, colorA = "#1460FF", colorB }: { rows: Row[]; colorA?: string; colorB: string }) {
  return (
    <dl className="flex flex-col gap-3">
      {rows.map((row) => {
        const [shareA, shareB] = barShares(row.a, row.b, row.lowerIsBetter);
        const show = (value: number | null) => (value === null ? "–" : row.format ? row.format(value) : String(value));
        return (
          <div key={row.label} className="grid grid-cols-[2.5rem_minmax(0,1fr)_6.5rem_minmax(0,1fr)_2.5rem] items-center gap-1.5 text-[15px] sm:grid-cols-[3rem_minmax(0,1fr)_8rem_minmax(0,1fr)_3rem]">
            <dd className="m-0 font-extrabold tabular-nums">{show(row.a)}</dd>
            <span aria-hidden="true" className="flex h-2 justify-end rounded-full bg-white/10">
              <span className="h-2 rounded-full" style={{ width: `${shareA}%`, background: colorA }} />
            </span>
            <dt className="text-center text-xs text-[var(--color-text-muted)]">{row.label}</dt>
            <span aria-hidden="true" className="h-2 rounded-full bg-white/10">
              <span className="block h-2 rounded-full" style={{ width: `${shareB}%`, background: colorB }} />
            </span>
            <dd className="m-0 text-right font-extrabold tabular-nums">{show(row.b)}</dd>
          </div>
        );
      })}
    </dl>
  );
}
