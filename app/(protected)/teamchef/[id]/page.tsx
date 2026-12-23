import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarCheck, CarFront, CheckCircle2, ChevronRight, CircleDashed, Crown, Flag, Handshake, Shield, TrendingDown, TrendingUp, Users } from "lucide-react";
import { BalanceCurve, Money, TeamDot, shortDate, tone } from "@/components/finance/FinanceBits";
import AppLayout from "@/components/layout/AppLayout";
import PageHeader from "@/components/ui/PageHeader";
import { formatEuroShort } from "@/lib/archive/finance-view";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { getTeamFinanceDetail } from "@/lib/finance/overview-server";
import { goalStatusLabels, type GoalStatus } from "@/lib/finance/sponsor-goals";
import { getTeamSponsorGoals, type TeamSponsorGoals } from "@/lib/finance/sponsor-server";
import SponsorLogo from "@/components/finance/SponsorLogo";
import SponsorTargetStatus from "@/components/finance/SponsorTargetStatus";
import { buildTeamFinanceView } from "@/lib/finance/team-view";
import { getPrincipalTeams } from "@/lib/teams/principal-teams";

export const metadata = { title: "Teamchef-Channel" };

type Props = { params: Promise<{ id: string }> };

const statusStyle: Record<GoalStatus, string> = {
  reached: "bg-emerald-500/15 text-emerald-200",
  running: "bg-sky-500/15 text-sky-200",
  "on-track": "bg-emerald-500/15 text-emerald-200",
  "off-track": "bg-amber-500/15 text-amber-200",
  open: "bg-white/5 text-[var(--color-text-muted)]",
};

function SectionTitle({ icon, children, action }: { icon: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <h2 className="flex min-w-0 flex-1 items-center gap-2 text-lg font-black">
        {icon}
        {children}
      </h2>
      {action}
    </div>
  );
}

/** The team principal's own channel: everything about their team, and only their team. */
export default async function TeamPrincipalChannelPage({ params }: Props) {
  const user = await requireAuthenticatedUser();
  const organizationId = Number((await params).id);
  if (!Number.isInteger(organizationId) || organizationId <= 0) return notFound();

  // Team principals see their own team; the owners can look into every channel.
  const own = (await getPrincipalTeams(user.id)).some((team) => team.id === organizationId);
  if (!own && !hasPermission(user.roles, Permission.ManageFinance)) return notFound();

  const prisma = getPrismaClient();
  const [detail, goals, lineup] = await Promise.all([
    getTeamFinanceDetail(organizationId, user.id),
    getTeamSponsorGoals(organizationId).catch((): TeamSponsorGoals[] => []),
    prisma.driverSeasonAssignment.findMany({
      where: { organizationId, active: true, season: { isCurrent: true } },
      orderBy: [{ league: { displayOrder: "asc" } }, { lineupStatus: "asc" }, { driver: { name: "asc" } }],
      select: { id: true, lineupStatus: true, league: { select: { code: true } }, driver: { select: { id: true, name: true, number: true, marketValueEuro: true } } },
    }),
  ]);
  if (!detail) return notFound();

  const view = buildTeamFinanceView(detail.bookings);
  const color = /^#[0-9a-f]{6}$/i.test(detail.team.color) ? detail.team.color : "#3b82f6";
  const archive = detail.archive;
  const curve = view.curve.length > 1 ? view.curve : archive ? archive.checkpoints.map((checkpoint) => ({ label: checkpoint.title, value: checkpoint.value })) : [];
  const lastRace = view.races.find((group) => group.raceId !== null) ?? null;
  const goalCount = goals.reduce((sum, contract) => sum + contract.goals.length + (contract.target ? 1 : 0), 0);
  const reached = goals.reduce((sum, contract) => sum + contract.goals.filter((goal) => goal.progress.status === "reached" || goal.progress.status === "running").length + (contract.target?.progress && (contract.target.progress.status === "reached" || contract.target.progress.status === "on-track") ? 1 : 0), 0);
  const leagues = new Map<string, typeof lineup>();
  for (const entry of lineup) leagues.set(entry.league.code, [...(leagues.get(entry.league.code) ?? []), entry]);

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader title={detail.team.name} eyebrow="Teamchef-Channel" subtitle="Alles über dein Team – nur für dich sichtbar." icon={Shield}>
          <Link href={`/teamchannel/${organizationId}`} className="wizard-secondary-button min-h-11">
            <CalendarCheck size={17} aria-hidden="true" />
            Team-Channel
          </Link>
        </PageHeader>

        {/* Account */}
        <section
          className="relative min-w-0 overflow-hidden rounded-3xl border p-5 sm:p-7"
          style={{ borderColor: `color-mix(in srgb, ${color} 55%, transparent)`, background: `linear-gradient(140deg, color-mix(in srgb, ${color} 30%, var(--color-card)), var(--color-card) 75%)` }}
        >
          <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-[var(--color-text-muted)]">
            <TeamDot color={color} size="size-3" />
            Kontostand · Platz {detail.rank} von {detail.teamCount}
          </p>
          <p className={`mt-3 break-words text-4xl font-black tabular-nums sm:text-6xl ${detail.balance < 0 ? "text-rose-300" : "text-white"}`}>{formatEuroShort(detail.balance)}</p>
          <p className="mt-2 flex items-center gap-2 text-sm text-[var(--color-text-muted)]">
            <Flag size={15} aria-hidden="true" />
            {detail.standAfter.label}
            {detail.standAfter.date ? ` · ${shortDate(detail.standAfter.date)}` : ""}
          </p>
          {lastRace ? (
            <p className="mt-3 inline-flex flex-wrap items-center gap-2 rounded-xl bg-black/25 px-3 py-2 text-sm font-bold">
              Letztes Rennen ({lastRace.title}): <Money value={lastRace.net} signed className={tone(lastRace.net)} />
            </p>
          ) : null}
        </section>

        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <div className="surface-panel min-w-0 p-4">
            <p className="flex items-center gap-2 text-xs font-bold text-[var(--color-text-muted)]"><TrendingUp size={14} className="text-emerald-300" aria-hidden="true" />Einnahmen</p>
            <Money value={view.income} className="mt-1.5 block text-xl font-black text-emerald-300 sm:text-2xl" />
          </div>
          <div className="surface-panel min-w-0 p-4">
            <p className="flex items-center gap-2 text-xs font-bold text-[var(--color-text-muted)]"><TrendingDown size={14} className="text-rose-300" aria-hidden="true" />Ausgaben</p>
            <Money value={view.expenses} className="mt-1.5 block text-xl font-black text-rose-300 sm:text-2xl" />
          </div>
          <div className="surface-panel min-w-0 p-4">
            <p className="flex items-center gap-2 text-xs font-bold text-[var(--color-text-muted)]"><CarFront size={14} className="text-amber-300" aria-hidden="true" />Schäden</p>
            <Money value={view.damages.total} className={`mt-1.5 block text-xl font-black sm:text-2xl ${view.damages.total < 0 ? "text-rose-300" : ""}`} />
            <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">{view.damages.count}×</p>
          </div>
          <div className="surface-panel min-w-0 p-4">
            <p className="flex items-center gap-2 text-xs font-bold text-[var(--color-text-muted)]"><Handshake size={14} className="text-sky-300" aria-hidden="true" />Sponsorziele</p>
            <p className="mt-1.5 text-xl font-black sm:text-2xl">{goalCount ? `${reached} / ${goalCount}` : "–"}</p>
            <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">{goalCount ? "erreicht oder auf Kurs" : "noch keine Verträge"}</p>
          </div>
        </div>

        {/* Sponsors and their goals */}
        <section className="min-w-0" aria-label="Sponsoren">
          <SectionTitle icon={<Handshake size={18} aria-hidden="true" />}>
            Sponsoren &amp; Ziele
            {goals.length === 0 && archive?.sponsors ? <span className="text-sm font-bold text-[var(--color-text-muted)]">· Saison {archive.season}</span> : null}
          </SectionTitle>
          {goals.length ? (
            <div className="grid gap-3 lg:grid-cols-2">
              {goals.map((contract) => (
                <article key={contract.id} className={`surface-panel min-w-0 p-4 ${contract.tier === "MAIN" ? "border-amber-500/40" : ""}`}>
                  <div className="flex items-start gap-3">
                    <SponsorLogo logoUrl={contract.logoUrl} name={contract.sponsorName} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className={`flex items-center gap-1.5 text-xs font-black ${contract.tier === "MAIN" ? "text-amber-300" : "text-[var(--color-text-muted)]"}`}>
                        {contract.tier === "MAIN" ? <Crown size={13} aria-hidden="true" /> : null}
                        {contract.tier === "MAIN" ? "Hauptsponsor" : "Nebensponsor"}
                      </p>
                      <p className="mt-0.5 truncate text-lg font-black">{contract.sponsorName}</p>
                    </div>
                    <span className="shrink-0 text-right text-xs text-[var(--color-text-muted)]">
                      erhalten
                      <Money value={Number(contract.paidEuro)} className="block text-base font-black text-emerald-300" />
                    </span>
                  </div>
                  {contract.target ? <div className="mt-3"><SponsorTargetStatus target={contract.target} /></div> : null}
                  <ul className={`${contract.goals.length ? "mt-3" : ""} grid gap-3`}>
                    {contract.goals.map((goal) => (
                      <li key={goal.condition.id} className="min-w-0">
                        <div className="flex items-start gap-2 text-sm">
                          {goal.progress.status === "reached" ? (
                            <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-300" aria-hidden="true" />
                          ) : (
                            <CircleDashed size={17} className="mt-0.5 shrink-0 text-[var(--color-text-muted)]" aria-hidden="true" />
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block font-bold">{goal.label}</span>
                            <span className="block text-xs text-[var(--color-text-muted)]">
                              {goal.progress.text} · <Money value={Number(goal.condition.amountEuro)} className="font-bold text-white" />
                              {goal.progress.earnedEuro > BigInt(0) && goal.progress.status !== "reached" ? (
                                <> · bisher <Money value={Number(goal.progress.earnedEuro)} className="text-emerald-300" /></>
                              ) : null}
                            </span>
                          </span>
                          <span className={`shrink-0 rounded-lg px-2 py-1 text-xs font-black ${statusStyle[goal.progress.status]}`}>{goalStatusLabels[goal.progress.status]}</span>
                        </div>
                        {goal.progress.progress !== null ? (
                          <span className="ml-[25px] mt-1.5 block h-1.5 overflow-hidden rounded-full bg-slate-800">
                            <span
                              className={`block h-full rounded-full ${goal.progress.status === "off-track" ? "bg-amber-400" : goal.progress.status === "open" ? "bg-slate-600" : "bg-emerald-500"}`}
                              style={{ width: `${Math.round(goal.progress.progress * 100)}%` }}
                            />
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          ) : archive?.sponsors ? (
            <div className="grid gap-2 md:grid-cols-2">
              {[...archive.sponsors.main.map((sponsor) => ({ ...sponsor, main: true })), ...archive.sponsors.secondary.map((sponsor) => ({ ...sponsor, main: false }))].map((sponsor) => (
                <article key={`${sponsor.main ? "m" : "n"}-${sponsor.name}`} className={`surface-panel min-w-0 p-4 ${sponsor.main ? "border-amber-500/40" : ""}`}>
                  <p className={`flex items-center gap-1.5 text-xs font-black ${sponsor.main ? "text-amber-300" : "text-[var(--color-text-muted)]"}`}>
                    {sponsor.main ? <Crown size={13} aria-hidden="true" /> : null}
                    {sponsor.main ? "Hauptsponsor" : "Nebensponsor"}
                  </p>
                  <p className="mt-0.5 text-lg font-black">{sponsor.name}</p>
                  {sponsor.amount !== null ? <Money value={sponsor.amount} className="text-sm font-bold text-emerald-300" /> : null}
                  {sponsor.detail ? <p className="mt-1 break-words text-xs text-[var(--color-text-muted)]">Ziel: {sponsor.detail}</p> : null}
                </article>
              ))}
              <p className="text-xs text-[var(--color-text-muted)] md:col-span-2">Für Saison {archive.season} ist im Archiv nur festgehalten, welche Sponsoren ihr hattet. Ab den neuen Verträgen siehst du hier live, wie weit jedes Ziel ist.</p>
            </div>
          ) : (
            <p className="surface-panel p-4 text-sm text-[var(--color-text-muted)]">Noch keine Sponsoren. Sobald Verträge stehen, siehst du hier jedes Ziel und wie weit ihr seid.</p>
          )}
        </section>

        <div className="grid min-w-0 gap-6 lg:grid-cols-2">
          {curve.length > 1 ? (
            <section className="surface-panel min-w-0 p-4" aria-label="Kontoverlauf">
              <SectionTitle icon={<TrendingUp size={18} aria-hidden="true" />}>Kontoverlauf{view.curve.length > 1 ? "" : archive ? ` · Saison ${archive.season}` : ""}</SectionTitle>
              <BalanceCurve points={curve} color={color} label="Kontoverlauf" />
            </section>
          ) : null}

          <section className="surface-panel min-w-0 p-4" aria-label="Schäden">
            <SectionTitle icon={<CarFront size={18} aria-hidden="true" />}>Letzte Schäden</SectionTitle>
            {view.damages.count === 0 ? (
              <p className="text-sm text-[var(--color-text-muted)]">Keine Schäden in dieser Saison.</p>
            ) : (
              <ul className="divide-y divide-[var(--color-border)]">
                {view.damages.list.slice(0, 5).map((damage) => (
                  <li key={damage.id} className="flex min-h-12 items-start gap-3 py-2 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold">{damage.race?.name ?? "Ohne Rennen"}</span>
                      <span className="block text-xs text-[var(--color-text-muted)]">{[damage.race ? shortDate(damage.race.scheduledAt) : null, damage.driver, damage.description].filter(Boolean).join(" · ")}</span>
                    </span>
                    <Money value={damage.amount} className="shrink-0 font-black text-rose-300" />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {lineup.length ? (
          <section className="min-w-0" aria-label="Fahrer">
            <SectionTitle icon={<Users size={18} aria-hidden="true" />}>Deine Fahrer</SectionTitle>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {[...leagues.entries()].map(([league, entries]) => (
                <div key={league} className="surface-panel min-w-0 p-3">
                  <p className="text-xs font-black text-[var(--color-text-muted)]">{league}</p>
                  <ul className="mt-1 grid gap-1">
                    {entries.map((entry) => (
                      <li key={entry.id}>
                        <Link href={`/drivers/${entry.driver.id}`} className="flex min-h-11 items-center gap-2 text-sm">
                          <span className="w-8 shrink-0 text-xs font-black text-[var(--color-text-muted)]">{entry.driver.number ? `#${entry.driver.number}` : ""}</span>
                          <span className="min-w-0 flex-1 truncate font-bold">{entry.driver.name}</span>
                          {entry.lineupStatus !== "PRIMARY" ? <span className="shrink-0 text-xs text-[var(--color-text-muted)]">Reserve</span> : null}
                          {entry.driver.marketValueEuro ? <Money value={Number(entry.driver.marketValueEuro)} className="shrink-0 text-xs font-bold" /> : null}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <Link href={`/finance/${organizationId}`} className="surface-panel flex min-h-14 items-center gap-3 px-4 py-3 font-bold transition hover:border-[var(--color-primary)]">
          <span className="min-w-0 flex-1">
            Alle Finanzdetails
            <span className="block text-xs font-normal text-[var(--color-text-muted)]">Rennen für Rennen, alle Buchungen, wofür das Geld floss</span>
          </span>
          <ChevronRight size={18} className="shrink-0 text-[var(--color-text-muted)]" aria-hidden="true" />
        </Link>
      </div>
    </AppLayout>
  );
}
