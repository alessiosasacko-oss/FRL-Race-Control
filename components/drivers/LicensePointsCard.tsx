import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import {
  licenseStatus,
  licenseStatusLabels,
  licenseStatusTone,
  QUALIFYING_BAN_POINTS,
  RACE_BAN_POINTS,
} from "@/lib/drivers/license-points";
import type { LicenseEntry } from "@/lib/drivers/license-points-queries";

const toneClasses = {
  green: "border-emerald-500/35 bg-emerald-500/10 text-emerald-200",
  yellow: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  orange: "border-orange-500/45 bg-orange-500/15 text-orange-200",
  red: "border-red-500/50 bg-red-500/15 text-red-200",
} as const;

const barClasses = {
  green: "bg-emerald-400",
  yellow: "bg-amber-400",
  orange: "bg-orange-500",
  red: "bg-red-500",
} as const;

const sessionLabels: Record<string, string> = {
  RACE: "Rennen",
  SPRINT: "Sprint",
  QUALIFYING: "Qualifying",
};

/** Points bar with the 6 (Quali-Sperre) and 10 (Rennsperre) marks. */
export function LicensePointsBar({ points }: { points: number }) {
  const tone = licenseStatusTone[licenseStatus(points)];
  const width = Math.min(100, (points / RACE_BAN_POINTS) * 100);
  return (
    <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-white/[0.07]" aria-hidden="true">
      <div className={`h-full ${barClasses[tone]}`} style={{ width: `${width}%` }} />
      <span className="absolute inset-y-0 w-0.5 bg-white/40" style={{ left: `${(QUALIFYING_BAN_POINTS / RACE_BAN_POINTS) * 100}%` }} />
    </div>
  );
}

export function LicenseStatusBadge({ points }: { points: number }) {
  const status = licenseStatus(points);
  return (
    <span className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-[0.68rem] font-black uppercase tracking-[0.08em] ${toneClasses[licenseStatusTone[status]]}`}>
      {licenseStatusLabels[status]}
    </span>
  );
}

export default function LicensePointsCard({
  total,
  seasonName,
  entries,
}: {
  total: number;
  seasonName: string | null;
  entries: LicenseEntry[];
}) {
  return (
    <section className="surface-panel p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">{seasonName ?? "Aktuelle Saison"}</p>
          <h2 className="mt-1.5 flex items-center gap-2 text-lg font-black uppercase text-white">
            <ShieldAlert size={19} className="text-red-300" /> Strafpunkte
          </h2>
        </div>
        <LicenseStatusBadge points={total} />
      </div>
      <p className="mt-4 flex items-baseline gap-2">
        <span className="text-4xl font-black tabular-nums text-white">{total}</span>
        <span className="text-sm font-semibold text-slate-400">/ {RACE_BAN_POINTS} Punkte</span>
      </p>
      <div className="mt-3">
        <LicensePointsBar points={total} />
        <div className="mt-1.5 flex justify-between text-[0.65rem] font-semibold uppercase tracking-[0.08em] text-slate-500">
          <span>0</span>
          <span>{QUALIFYING_BAN_POINTS} · Quali-Sperre</span>
          <span>{RACE_BAN_POINTS} · Rennsperre</span>
        </div>
      </div>
      {entries.length > 0 ? (
        <ul className="mt-5 divide-y divide-slate-800 border-t border-slate-800">
          {entries.map((entry) => (
            <li key={entry.id} className="flex items-center gap-3 py-2.5">
              <span className="flex h-8 min-w-10 items-center justify-center rounded-md bg-red-500/15 px-2 text-sm font-black tabular-nums text-red-200">
                +{entry.points}
              </span>
              <span className="min-w-0 flex-1">
                <Link href={`/results/${entry.raceId}`} className="block truncate text-sm font-bold text-white hover:text-blue-200">
                  R{String(entry.round).padStart(2, "0")} · {entry.raceName}
                </Link>
                <span className="block truncate text-xs text-slate-500">
                  {entry.leagueCode} · {sessionLabels[entry.session] ?? entry.session}
                  {entry.reason ? ` · ${entry.reason}` : ""}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-5 text-sm text-slate-400">Keine Strafpunkte in dieser Saison. 👍</p>
      )}
    </section>
  );
}
