import Link from "next/link";
import { Eye, Milestone, Sparkles, Trophy } from "lucide-react";
import WrappedPublishPanel from "@/components/wrapped/WrappedPublishPanel";
import PageHeader from "@/components/ui/PageHeader";
import { requirePermission } from "@/lib/auth/session";
import { WRAPPED_MANAGE_PERMISSION } from "@/lib/wrapped/access";
import { listSeasonWrappedDrivers, listWrappedSeasons } from "@/lib/wrapped/queries";

export const metadata = { title: "FRL Wrapped" };

type AdminWrappedPageProps = { searchParams: Promise<{ season?: string }> };

/** Tabellen, Inhaber, Co-Inhaber and Race-Control Staff: preview every driver's Wrapped and release it. */
export default async function AdminWrappedPage({ searchParams }: AdminWrappedPageProps) {
  await requirePermission(WRAPPED_MANAGE_PERMISSION);
  const { season: seasonParam } = await searchParams;
  const seasons = await listWrappedSeasons();
  const selected = seasons.find((season) => season.id === seasonParam) ?? seasons[0] ?? null;
  const drivers = selected ? await listSeasonWrappedDrivers(selected.id) : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="FRL Wrapped"
        eyebrow="Saisonrückblick"
        icon={Sparkles}
        subtitle="Der persönliche Saisonrückblick jedes Fahrers. Bis zur Veröffentlichung sieht ihn nur das Team."
        backHref="/admin"
        backLabel="Zurück zur Administration"
      />

      {seasons.length === 0 || !selected ? (
        <p className="master-card text-slate-400">
          Sobald die ersten Rennen einer Saison veröffentlicht sind, erscheint sie hier.
        </p>
      ) : (
        <>
          <nav aria-label="Saisons" className="flex flex-wrap gap-2">
            {seasons.map((season) => {
              const active = season.id === selected.id;
              return (
                <Link
                  key={season.id}
                  href={`/admin/wrapped?season=${season.id}`}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-bold transition ${
                    active ? "border-[var(--color-primary)] bg-[color-mix(in_srgb,var(--color-primary)_15%,transparent)] text-white" : "border-slate-800 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  {season.name}
                  <span className="status-dot" data-state={season.publishedAt ? "done" : "draft"} />
                </Link>
              );
            })}
          </nav>

          <WrappedPublishPanel
            seasonId={selected.id}
            seasonName={selected.name}
            published={Boolean(selected.publishedAt)}
            finished={selected.finished}
            driverCount={drivers.length}
          />

          <Link href={`/wrapped/${selected.id}/saison`} className="flex min-h-14 items-center gap-3 rounded-xl border border-[var(--color-primary)]/50 bg-[var(--color-card)] px-4 py-3 font-bold text-white transition hover:border-[var(--color-primary)]">
            <Trophy size={20} className="shrink-0 text-[var(--color-primary)]" />
            <span className="min-w-0 flex-1">
              Die ganze Saison ansehen
              <span className="block text-xs font-normal text-slate-400">Champions aller Ligen, Rekorde, Team der Saison{selected.source === "archive" ? ", Finanzen" : ""}</span>
            </span>
            <Eye size={18} className="shrink-0 text-slate-400" />
          </Link>

          <section>
            <h2 className="mb-3 text-lg font-black text-white">Vorschau pro Fahrer</h2>
            {drivers.length === 0 ? (
              <p className="master-card text-slate-400">Noch keine gewerteten Rennen in dieser Saison.</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {drivers.map((driver) => (
                  <li key={driver.driverId} className="flex gap-2">
                    <Link
                      href={`/wrapped/${selected.id}?driver=${driver.driverId}`}
                      className="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-xl border border-slate-800 bg-[var(--color-card)] px-4 py-3 transition hover:border-slate-600"
                    >
                      <span className="w-12 shrink-0 text-lg font-black italic text-white">
                        {driver.standing ? `P${driver.standing}` : "–"}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold text-white">{driver.name}</span>
                        <span className="block truncate text-xs text-slate-400">
                          {driver.league} · {driver.team}
                          {driver.userId ? "" : driver.driverId < 0 ? " · nicht verknüpft" : " · ohne Konto"}
                        </span>
                      </span>
                      <Eye size={18} className="shrink-0 text-slate-400" />
                    </Link>
                    {driver.driverId > 0 ? (
                      <Link
                        href={`/wrapped/karriere?driver=${driver.driverId}`}
                        aria-label={`Karriere von ${driver.name} ansehen`}
                        title="Karriere-Rückblick"
                        className="grid min-h-16 w-12 shrink-0 place-items-center rounded-xl border border-slate-800 bg-[var(--color-card)] text-slate-400 transition hover:border-slate-600 hover:text-white"
                      >
                        <Milestone size={18} />
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
