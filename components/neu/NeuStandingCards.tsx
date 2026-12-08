import Link from "next/link";
import DriverAvatar from "@/components/drivers/DriverAvatar";
import TeamLogo from "@/components/teams/TeamLogo";

type Team = { id: number; name: string; shortName: string; color: string | null; logoUrl: string | null };
type DriverRow = { position: number; points: number; wins: number; podiums: number; driver: { id: number; name: string; number: number; imageUrl: string | null; team: Team | null } };
type TeamRow = { position: number; points: number; wins: number; podiums: number; team: Team };

const points = (value: number) => value.toLocaleString("de-DE", { maximumFractionDigits: 1 });
const safeColor = (color: string | null | undefined) => (color && /^#[0-9a-f]{6}$/i.test(color) ? color : "#6B7280");

// Hand-drawn brush edge in team colour (behind the driver picture / team logo).
const BRUSH_RIGHT = "M62 0 L190 0 L190 92 L40 92 L58 84 L30 76 L60 68 L24 58 L56 50 L34 42 L62 34 L28 24 L58 16 L38 8 Z";
const BRUSH_LEFT = "M0 0 L150 0 L132 8 L162 16 L128 26 L158 36 L126 46 L160 56 L130 66 L156 76 L134 86 L150 96 L0 96 Z";

/** WM-Stand in the "neu" design: one card per driver with picture and team-colour brush. */
export function NeuDriverCards({ standings }: { standings: DriverRow[] }) {
  return (
    <ol className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
      {standings.map((row) => {
        const color = safeColor(row.driver.team?.color);
        return (
          <li key={row.driver.id}>
            <Link href={`/drivers/${row.driver.id}`} className="relative block h-24 overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-card)] transition hover:border-slate-500">
              <svg className="absolute right-0 top-0 h-full w-[12rem]" viewBox="0 0 190 92" preserveAspectRatio="none" aria-hidden="true"><path fill={color} d={BRUSH_RIGHT} /></svg>
              <span className="absolute right-6 top-1/2 -translate-y-1/2 rounded-full border-[3px] border-white/85 shadow-[0_6px_18px_rgb(0_0_0/0.45)]">
                <DriverAvatar imageUrl={row.driver.imageUrl} name={row.driver.name} size="lg" />
              </span>
              <span className="relative block max-w-[calc(100%-9.5rem)] px-4 pt-3.5">
                <span className="block truncate text-[17px] font-extrabold">
                  <span className={row.position <= 3 ? "text-[#FFB020]" : "text-[var(--color-text-muted)]"}>{row.position}.</span> {row.driver.name}
                </span>
                <span className="mt-0.5 block truncate text-[13px] text-[var(--color-text-muted)]">#{row.driver.number} · {row.driver.team?.name ?? "Ohne Team"}</span>
                <span className="mt-2 flex items-center gap-1.5 whitespace-nowrap text-sm text-slate-300">
                  <span aria-hidden="true" className="h-1 w-4 rounded-sm" style={{ background: color }} />
                  <b className="text-white">{points(row.points)}</b> / Punkte
                  {row.wins ? <span className="ml-1 hidden text-xs text-[var(--color-text-muted)] min-[420px]:inline">· {row.wins} {row.wins === 1 ? "Sieg" : "Siege"}</span> : null}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

/** Team-WM in the "neu" design: brush on the left with the team logo, points on the right. */
export function NeuTeamCards({ standings }: { standings: TeamRow[] }) {
  return (
    <ol className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
      {standings.map((row) => {
        const color = safeColor(row.team.color);
        return (
          <li key={row.team.id}>
            <Link href={`/teams/${row.team.id}`} className="relative block h-24 overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-card)] transition hover:border-slate-500">
              <svg className="absolute left-0 top-0 h-full w-[10rem]" viewBox="0 0 200 96" preserveAspectRatio="none" aria-hidden="true"><path fill={color} d={BRUSH_LEFT} /></svg>
              <span className="absolute left-5 top-1/2 -translate-y-1/2">
                <TeamLogo logoUrl={row.team.logoUrl} teamName={row.team.name} shortName={row.team.shortName} primaryColor={color} size="lg" />
              </span>
              <span className="absolute right-4 top-4 max-w-[calc(100%-10.5rem)] text-right">
                <span className="block truncate text-[17px] font-extrabold"><span className="text-[var(--color-text-muted)]">{row.position}.</span> {row.team.name}</span>
                <span className="mt-1 block text-sm text-slate-300"><b className="text-white">{points(row.points)}</b> / Punkte</span>
                <span className="mt-1.5 block text-xs text-[var(--color-text-muted)]">{row.wins} Siege · {row.podiums} Podien</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
