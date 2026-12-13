import Link from "next/link";
import { Archive, CalendarDays, Flag, Gauge, Landmark, Timer, Trophy } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import EmptyState from "@/components/ui/EmptyState";
import PageHeader from "@/components/ui/PageHeader";
import Tabs from "@/components/ui/Tabs";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getArchiveSeasonDetail, listArchiveSeasons } from "@/lib/archive/seasons";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const dateFormat = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
const pointsFormat = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });

function day(iso: string | null): string {
  return iso ? dateFormat.format(new Date(`${iso}T00:00:00.000Z`)) : "–";
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function SeasonArchivePage({ searchParams }: Props) {
  const user = await requirePermission(Permission.ViewChampionship);
  const canViewFinance = hasPermission(user.roles, Permission.ViewFinance);
  const params = await searchParams;
  const seasons = await listArchiveSeasons();
  const leagues = [...new Set(seasons.map((season) => season.leagueCode))].sort((a, b) => a.localeCompare(b, "de", { numeric: true }));

  if (seasons.length === 0) {
    return (
      <AppLayout>
        <div className="page-stack">
          <PageHeader title="Saisonarchiv" eyebrow="Frühere Saisons" icon={Archive} />
          <EmptyState title="Noch keine alten Saisons" description="Sobald frühere Saisons im Archiv stehen, findest du hier Kalender, Ergebnisse und Endstände." />
        </div>
      </AppLayout>
    );
  }

  const league = leagues.includes(first(params.liga) ?? "") ? first(params.liga)! : leagues[0];
  const leagueSeasons = seasons.filter((season) => season.leagueCode === league);
  const requested = Number(first(params.saison));
  const season = leagueSeasons.find((entry) => entry.id === requested) ?? leagueSeasons[0];
  const { calendar, standings } = await getArchiveSeasonDetail(season.id);
  const done = calendar.filter((race) => race.winner).length;

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader title="Saisonarchiv" eyebrow="Frühere Saisons" subtitle="Alle vergangenen Saisons mit Rennkalender, Siegern und Endstand." icon={Archive}>
          {canViewFinance ? <Link href="/finanzarchiv" className="wizard-secondary-button min-h-11"><Landmark size={17} />Finanzarchiv</Link> : null}
        </PageHeader>

        <Tabs label="Liga wählen" items={leagues.map((code) => ({ label: code, href: `/saisonarchiv?liga=${encodeURIComponent(code)}`, active: code === league }))} />

        <nav aria-label="Saison wählen" className="scroll-strip -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {leagueSeasons.map((entry) => {
            const active = entry.id === season.id;
            return (
              <Link
                key={entry.id}
                href={`/saisonarchiv?liga=${encodeURIComponent(league)}&saison=${entry.id}`}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-11 shrink-0 flex-col justify-center rounded-xl border px-3 py-1.5 text-left transition ${active ? "border-[var(--color-primary)] bg-[var(--color-primary)]/15 text-[var(--color-text)]" : "border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]"}`}
              >
                <span className="text-sm font-black">{entry.name}</span>
                {entry.startsOn ? <span className="text-[11px]">{day(entry.startsOn)} – {day(entry.endsOn)}</span> : null}
              </Link>
            );
          })}
        </nav>

        <section className="surface-panel min-w-0 p-4 sm:p-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-xl font-black">{league} · {season.name}</h2>
              <p className="mt-1 text-sm text-[var(--color-text-muted)]">
                {season.startsOn ? `${day(season.startsOn)} bis ${day(season.endsOn)} · ` : ""}{calendar.length} Rennen{done < calendar.length ? ` (${done} mit Ergebnis)` : ""}
              </p>
            </div>
            {standings[0] ? (
              <p className="inline-flex items-center gap-2 rounded-xl bg-amber-500/15 px-3 py-2 text-sm font-bold text-amber-200">
                <Trophy size={16} aria-hidden="true" /> Meister: {standings[0].name}
              </p>
            ) : null}
          </div>
        </section>

        <section className="min-w-0" aria-labelledby="kalender">
          <h3 id="kalender" className="mb-3 flex items-center gap-2 text-lg font-black"><CalendarDays size={18} aria-hidden="true" /> Rennkalender</h3>
          <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {calendar.map((race) => (
              <li key={race.id} className="surface-panel min-w-0 p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="min-w-0 truncate font-black"><span className="text-[var(--color-text-muted)]">R{race.round}</span> {race.name}</p>
                  <span className="shrink-0 text-xs font-semibold text-[var(--color-text-muted)]">{day(race.date)}</span>
                </div>
                <dl className="mt-2 grid gap-1 text-sm">
                  <div className="flex min-w-0 items-center gap-2"><dt className="shrink-0"><Flag size={14} aria-label="Sieger" /></dt><dd className="min-w-0 truncate">{race.winner ?? "–"}{race.winnerTeam ? <span className="text-[var(--color-text-muted)]"> · {race.winnerTeam}</span> : null}</dd></div>
                  <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--color-text-muted)]">
                    <span className="inline-flex min-w-0 items-center gap-1"><Gauge size={13} aria-label="Pole" /> <span className="truncate">{race.pole ?? "–"}</span></span>
                    <span className="inline-flex min-w-0 items-center gap-1"><Timer size={13} aria-label="Schnellste Runde" /> <span className="truncate">{race.fastestLap ?? "–"}</span></span>
                  </div>
                </dl>
              </li>
            ))}
          </ol>
        </section>

        <section className="min-w-0" aria-labelledby="endstand">
          <h3 id="endstand" className="mb-3 flex items-center gap-2 text-lg font-black"><Trophy size={18} aria-hidden="true" /> Endstand Fahrer</h3>

          {/* Phone and tablet: compact list */}
          <ol className="surface-panel divide-y divide-[var(--color-border)] lg:hidden">
            {standings.map((row, index) => (
              <li key={row.key} className="flex min-h-11 items-center gap-3 px-3 py-2">
                <span className="w-7 shrink-0 text-right text-sm font-black text-[var(--color-text-muted)]">{index + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{row.name}</span>
                  <span className="block truncate text-xs text-[var(--color-text-muted)]">{row.team ?? "–"} · {row.wins} Siege · {row.podiums} Podien</span>
                </span>
                <span className="shrink-0 text-right font-black tabular-nums">{pointsFormat.format(row.points)}</span>
              </li>
            ))}
          </ol>

          {/* Desktop: table */}
          <div className="surface-panel hidden overflow-hidden lg:block">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-[var(--color-text-muted)]">
                <tr>
                  <th className="px-4 py-3">Pos</th>
                  <th className="px-4 py-3">Fahrer</th>
                  <th className="px-4 py-3">Team</th>
                  <th className="px-4 py-3 text-right">Rennen</th>
                  <th className="px-4 py-3 text-right">Siege</th>
                  <th className="px-4 py-3 text-right">Podien</th>
                  <th className="px-4 py-3 text-right">Punkte</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {standings.map((row, index) => (
                  <tr key={row.key}>
                    <td className="px-4 py-2.5 font-black text-[var(--color-text-muted)]">{index + 1}</td>
                    <td className="px-4 py-2.5 font-bold">{row.name}</td>
                    <td className="px-4 py-2.5 text-[var(--color-text-muted)]">{row.team ?? "–"}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{row.races}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{row.wins}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{row.podiums}</td>
                    <td className="px-4 py-2.5 text-right font-black tabular-nums">{pointsFormat.format(row.points)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppLayout>
  );
}
