import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, Flag, Landmark, PiggyBank, TrendingDown, Wallet } from "lucide-react";
import { Money, shortDate, tone } from "@/components/finance/FinanceBits";
import FinanceRulesOverview from "@/components/finance/FinanceRulesOverview";
import AppLayout from "@/components/layout/AppLayout";
import EmptyState from "@/components/ui/EmptyState";
import PageHeader from "@/components/ui/PageHeader";
import TeamLogo from "@/components/teams/TeamLogo";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getFinanceOverview } from "@/lib/finance/overview-server";
import { getCurrentFinanceRules } from "@/lib/finance/queries";

export const metadata = { title: "Finanzen" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** All team accounts at a glance – one FRL finance, no split by league. */
export default async function FinancePage({ searchParams }: Props) {
  const user = await requirePermission(Permission.ViewFinance);
  // Old links (dashboard, bookmarks) pointed at ?organizationId=…
  const raw = (await searchParams).organizationId;
  const legacy = Number(Array.isArray(raw) ? raw[0] : raw);
  if (Number.isInteger(legacy) && legacy > 0) redirect(`/finance/${legacy}`);

  const [{ teams, standAfter }, rules] = await Promise.all([getFinanceOverview(user.id), getCurrentFinanceRules()]);
  const maxAbs = Math.max(1, ...teams.map((team) => Math.abs(team.balance)));
  const inRed = teams.filter((team) => team.balance < 0).length;
  const richest = teams[0];
  const mine = teams.filter((team) => team.mine);

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader title="Finanzen" eyebrow="Teamkonten" subtitle="Alle Teams auf einen Blick. Tippe auf ein Team für Schäden, Sponsoren und alle Buchungen." icon={Landmark} />

        {teams.length === 0 ? (
          <EmptyState title="Noch keine Teamkonten" description="Sobald die Teamkonten angelegt sind, stehen sie hier." />
        ) : (
          <>
            <section className="surface-panel min-w-0 p-4 sm:p-5">
              <p className="flex items-center gap-2 text-sm font-bold text-[var(--color-text-muted)]">
                <Flag size={16} aria-hidden="true" /> Stand
              </p>
              <h2 className="mt-1 text-2xl font-black leading-tight sm:text-3xl">{standAfter.label}</h2>
              {standAfter.date ? <p className="mt-1 text-sm text-[var(--color-text-muted)]">{shortDate(standAfter.date)}</p> : null}
              <div className="mt-4 flex flex-wrap gap-2 text-sm font-bold">
                {richest ? (
                  <span className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/15 px-3 py-2 text-emerald-200">
                    <Wallet size={16} aria-hidden="true" /> Vorne: {richest.name} · <Money value={richest.balance} />
                  </span>
                ) : null}
                {inRed > 0 ? (
                  <span className="inline-flex items-center gap-2 rounded-xl bg-rose-500/15 px-3 py-2 text-rose-200">
                    <TrendingDown size={16} aria-hidden="true" /> {inRed} {inRed === 1 ? "Team" : "Teams"} im Minus
                  </span>
                ) : null}
              </div>
            </section>

            {mine.length ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {mine.map((team) => (
                  <Link
                    key={team.organizationId}
                    href={`/finance/${team.organizationId}`}
                    className="flex min-h-16 items-center gap-3 rounded-2xl border px-4 py-3 transition hover:brightness-110"
                    style={{ borderColor: `color-mix(in srgb, ${team.color} 55%, transparent)`, background: `color-mix(in srgb, ${team.color} 16%, var(--color-card))` }}
                  >
                    <TeamLogo logoUrl={team.logoUrl} teamName={team.name} primaryColor={team.color} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-bold text-[var(--color-text-muted)]">Dein Team</span>
                      <span className="block truncate font-black">{team.name}</span>
                    </span>
                    <Money value={team.balance} className={`text-lg font-black ${team.balance < 0 ? "text-rose-300" : ""}`} />
                    <ChevronRight size={18} className="shrink-0 text-[var(--color-text-muted)]" aria-hidden="true" />
                  </Link>
                ))}
              </div>
            ) : null}

            <section className="min-w-0" aria-labelledby="kontostaende">
              <h3 id="kontostaende" className="mb-3 flex items-center gap-2 text-lg font-black">
                <Wallet size={18} aria-hidden="true" /> Kontostände
              </h3>
              <ol className="surface-panel divide-y divide-[var(--color-border)] overflow-hidden">
                {teams.map((team, index) => (
                  <li key={team.organizationId}>
                    <Link
                      href={`/finance/${team.organizationId}`}
                      className="grid min-h-16 grid-cols-[1.5rem_auto_minmax(0,1fr)_auto_1rem] items-center gap-x-3 px-3 py-2.5 transition hover:bg-white/[0.03]"
                    >
                      <span className="text-right text-sm font-black text-[var(--color-text-muted)]">{index + 1}</span>
                      <TeamLogo logoUrl={team.logoUrl} teamName={team.name} primaryColor={team.color} size="sm" />
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="truncate font-bold">{team.name}</span>
                          {team.mine ? <span className="shrink-0 rounded-md bg-[var(--color-primary)]/20 px-1.5 text-[11px] font-black">Dein Team</span> : null}
                        </span>
                        <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-slate-800">
                          <span
                            className={`block h-full rounded-full ${team.balance < 0 ? "bg-rose-500" : "bg-emerald-500"}`}
                            style={{ width: `${Math.max(2, (Math.abs(team.balance) / maxAbs) * 100)}%` }}
                          />
                        </span>
                      </span>
                      <span className="text-right">
                        <Money value={team.balance} className={`block font-black ${team.balance < 0 ? "text-rose-300" : ""}`} />
                        {team.lastRaceDelta !== null ? <Money value={team.lastRaceDelta} signed className={`block text-xs font-bold ${tone(team.lastRaceDelta)}`} /> : null}
                      </span>
                      <ChevronRight size={16} className="text-[var(--color-text-muted)]" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ol>
              {standAfter.raceId ? <p className="mt-2 text-xs text-[var(--color-text-muted)]">Die kleine Zahl ist Gewinn oder Verlust aus dem letzten Rennen.</p> : null}
            </section>
          </>
        )}

        <FinanceRulesOverview rules={rules.rules} leagueCode={null} seasonName={rules.seasonName} version={rules.version} showLeague={false} />
        <Link href="/finance/archiv" className="surface-panel flex min-h-14 items-center gap-3 px-4 py-3 font-bold transition hover:border-[var(--color-primary)]">
          <PiggyBank size={20} className="shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            Archiv
            <span className="block text-xs font-normal text-[var(--color-text-muted)]">Frühere Saisons: Kontostände, Gewinn/Verlust je Rennen, Sponsoren, Transfers</span>
          </span>
          <ChevronRight size={18} className="shrink-0 text-[var(--color-text-muted)]" aria-hidden="true" />
        </Link>
      </div>
    </AppLayout>
  );
}
