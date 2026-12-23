import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CarFront, ChartLine, ChevronRight, Crown, Flag, Handshake, Landmark, ListChecks, PiggyBank, ReceiptText, Shield, TrendingDown, TrendingUp } from "lucide-react";
import { BalanceCurve, Money, TeamDot, shortDate, tone } from "@/components/finance/FinanceBits";
import TeamLogo from "@/components/teams/TeamLogo";
import AppLayout from "@/components/layout/AppLayout";
import PageHeader from "@/components/ui/PageHeader";
import { financeTransactionTypeLabels, type FinanceTransactionType } from "@/domain";
import { formatEuroShort } from "@/lib/archive/finance-view";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { getTeamFinanceDetail } from "@/lib/finance/overview-server";
import { describeSponsorCondition } from "@/lib/finance/sponsors";
import SponsorLogo from "@/components/finance/SponsorLogo";
import SponsorTargetStatus from "@/components/finance/SponsorTargetStatus";
import { buildTeamFinanceView } from "@/lib/finance/team-view";

export const metadata = { title: "Teamfinanzen" };

type Props = { params: Promise<{ organizationId: string }> };

const label = (type: string) => financeTransactionTypeLabels[type as FinanceTransactionType] ?? type;

function Tile({ icon, title, children, hint }: { icon: ReactNode; title: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="surface-panel min-w-0 p-4">
      <p className="flex items-center gap-2 text-xs font-bold text-[var(--color-text-muted)]">
        {icon}
        {title}
      </p>
      <p className="mt-1.5 text-xl font-black sm:text-2xl">{children}</p>
      {hint ? <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">{hint}</p> : null}
    </div>
  );
}

function SectionTitle({ id, icon, children }: { id: string; icon: ReactNode; children: ReactNode }) {
  return (
    <h3 id={id} className="mb-3 flex items-center gap-2 text-lg font-black">
      {icon}
      {children}
    </h3>
  );
}

export default async function TeamFinancePage({ params }: Props) {
  const user = await requirePermission(Permission.ViewFinance);
  const organizationId = Number((await params).organizationId);
  if (!Number.isInteger(organizationId) || organizationId <= 0) return notFound();

  const [detail, leagues] = await Promise.all([
    getTeamFinanceDetail(organizationId, user.id),
    getPrismaClient().league.findMany({ select: { id: true, code: true } }),
  ]);
  if (!detail) return notFound();
  const leagueCodes = new Map(leagues.map((league) => [league.id, league.code]));

  const view = buildTeamFinanceView(detail.bookings);
  const color = /^#[0-9a-f]{6}$/i.test(detail.team.color) ? detail.team.color : "#3b82f6";
  const sponsorIncome = view.categories.find((category) => category.type === "SPONSOR_PAYMENT")?.total ?? 0;
  const hasRaces = view.races.some((group) => group.raceId !== null);
  const archive = detail.archive;
  const archiveCurve = archive ? archive.checkpoints.map((checkpoint) => ({ label: checkpoint.title, value: checkpoint.value })) : [];
  const liveMain = detail.liveSponsors.filter((contract) => contract.tier === "MAIN");
  const liveSecondary = detail.liveSponsors.filter((contract) => contract.tier === "SECONDARY");
  const maxCategory = Math.max(1, ...view.categories.map((category) => Math.abs(category.total)));

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader title={detail.team.name} eyebrow="Teamfinanzen" icon={Landmark} backHref="/finance" backLabel="Alle Teams">
          {/* Owners / Head of can look into every team's channel; team principals into their own. */}
          {hasPermission(user.roles, Permission.ManageFinance) || detail.mine ? (
            <Link href={`/teamchef/${detail.team.id}`} className="wizard-secondary-button min-h-11">
              <Shield size={17} aria-hidden="true" />
              Teamchef-Channel ansehen
            </Link>
          ) : null}
        </PageHeader>

        <section
          className="relative min-w-0 overflow-hidden rounded-3xl border p-5 sm:p-7"
          style={{ borderColor: `color-mix(in srgb, ${color} 55%, transparent)`, background: `linear-gradient(140deg, color-mix(in srgb, ${color} 30%, var(--color-card)), var(--color-card) 75%)` }}
        >
          <span className="absolute right-4 top-4 sm:right-7 sm:top-7"><TeamLogo logoUrl={detail.team.logoUrl} teamName={detail.team.name} primaryColor={color} size="lg" /></span>
          <p className="flex flex-wrap items-center gap-2 pr-20 text-sm font-bold text-[var(--color-text-muted)] sm:pr-24">
            <TeamDot color={color} size="size-3" />
            Platz {detail.rank} von {detail.teamCount}
            {detail.mine ? <span className="rounded-md bg-white/10 px-1.5 text-xs font-black text-white">Dein Team</span> : null}
          </p>
          <p className={`mt-3 break-words pr-20 text-4xl font-black tabular-nums sm:pr-24 sm:text-6xl ${detail.balance < 0 ? "text-rose-300" : "text-white"}`}>
            {formatEuroShort(detail.balance)}
          </p>
          <p className="mt-2 flex items-center gap-2 text-sm text-[var(--color-text-muted)]">
            <Flag size={15} aria-hidden="true" />
            {detail.standAfter.label}
            {detail.standAfter.date ? ` · ${shortDate(detail.standAfter.date)}` : ""}
          </p>
        </section>

        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Tile icon={<TrendingUp size={14} className="text-emerald-300" aria-hidden="true" />} title="Einnahmen" hint={view.start ? `ab Start ${formatEuroShort(view.start)}` : undefined}>
            <Money value={view.income} className="text-emerald-300" />
          </Tile>
          <Tile icon={<TrendingDown size={14} className="text-rose-300" aria-hidden="true" />} title="Ausgaben">
            <Money value={view.expenses} className="text-rose-300" />
          </Tile>
          <Tile icon={<CarFront size={14} className="text-amber-300" aria-hidden="true" />} title="Schäden" hint={`${view.damages.count} ${view.damages.count === 1 ? "Schaden" : "Schäden"}`}>
            <Money value={view.damages.total} className={view.damages.total < 0 ? "text-rose-300" : ""} />
          </Tile>
          <Tile icon={<Handshake size={14} className="text-sky-300" aria-hidden="true" />} title="Sponsorengeld">
            <Money value={sponsorIncome} className={sponsorIncome > 0 ? "text-emerald-300" : ""} />
          </Tile>
        </div>

        <div className="grid min-w-0 gap-6 lg:grid-cols-2">
          {/* Balance over the season (live), or the last season from the archive until the first race. */}
          {view.curve.length > 1 || archiveCurve.length > 1 ? (
            <section className="surface-panel min-w-0 p-4" aria-labelledby="verlauf">
              <SectionTitle id="verlauf" icon={<ChartLine size={18} aria-hidden="true" />}>
                Kontoverlauf{view.curve.length > 1 ? "" : archive ? ` · Saison ${archive.season}` : ""}
              </SectionTitle>
              <BalanceCurve points={view.curve.length > 1 ? view.curve : archiveCurve} color={color} label="Kontoverlauf" />
            </section>
          ) : null}

          <section className="surface-panel min-w-0 p-4" aria-labelledby="schaeden">
            <SectionTitle id="schaeden" icon={<CarFront size={18} aria-hidden="true" />}>Schäden</SectionTitle>
            {view.damages.count === 0 ? (
              <p className="text-sm text-[var(--color-text-muted)]">{hasRaces ? "Bisher kein einziger Schaden. Sauber gefahren." : "Noch keine Rennen in dieser Saison – Schäden erscheinen hier mit Rennen, Fahrer und Betrag."}</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2 text-sm">
                  <span className="rounded-xl bg-rose-500/15 px-3 py-1.5 font-bold text-rose-200">
                    {view.damages.count}× · <Money value={view.damages.total} />
                  </span>
                  {view.damages.worst ? (
                    <span className="rounded-xl bg-white/5 px-3 py-1.5 text-[var(--color-text-muted)]">
                      Teuerster: <Money value={view.damages.worst.amount} className="font-bold text-rose-300" /> {view.damages.worst.race ? `in ${view.damages.worst.race.name}` : ""}
                    </span>
                  ) : null}
                </div>
                {view.damages.byDriver.length > 1 ? (
                  <ul className="mt-3 grid gap-1 text-sm">
                    {view.damages.byDriver.map((entry) => (
                      <li key={entry.driver} className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate">{entry.driver}</span>
                        <span className="shrink-0 text-xs text-[var(--color-text-muted)]">{entry.count}×</span>
                        <Money value={entry.total} className="w-24 shrink-0 text-right font-bold text-rose-300" />
                      </li>
                    ))}
                  </ul>
                ) : null}
                <ul className="mt-3 divide-y divide-[var(--color-border)] border-t border-[var(--color-border)]">
                  {view.damages.list.map((damage) => (
                    <li key={damage.id} className="flex min-h-12 items-start gap-3 py-2 text-sm">
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold">{damage.race ? damage.race.name : "Ohne Rennen"}</span>
                        <span className="block text-xs text-[var(--color-text-muted)]">
                          {[damage.race ? shortDate(damage.race.scheduledAt) : shortDate(damage.createdAt), damage.driver, damage.description].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <Money value={damage.amount} className="shrink-0 font-black text-rose-300" />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>

        <section className="min-w-0" aria-labelledby="sponsoren">
          <SectionTitle id="sponsoren" icon={<Handshake size={18} aria-hidden="true" />}>
            Sponsoren{detail.liveSponsors.length === 0 && archive?.sponsors ? <span className="text-sm font-bold text-[var(--color-text-muted)]">· aus Saison {archive.season}</span> : null}
          </SectionTitle>
          {detail.liveSponsors.length ? (
            <div className="grid gap-2 md:grid-cols-2">
              {[...liveMain, ...liveSecondary].map((contract) => (
                <article key={contract.id} className={`surface-panel min-w-0 p-4 ${contract.tier === "MAIN" ? "border-amber-500/40" : ""}`}>
                  <div className="flex min-w-0 items-center gap-3">
                    <SponsorLogo logoUrl={contract.logoUrl} name={contract.sponsorName} size="md" />
                    <div className="min-w-0">
                      <p className={`flex items-center gap-1.5 text-xs font-black ${contract.tier === "MAIN" ? "text-amber-300" : "text-[var(--color-text-muted)]"}`}>
                        {contract.tier === "MAIN" ? <Crown size={13} aria-hidden="true" /> : null}
                        {contract.tier === "MAIN" ? "Hauptsponsor" : "Nebensponsor"}
                      </p>
                      <p className="mt-0.5 break-words text-lg font-black">{contract.sponsorName}</p>
                    </div>
                  </div>
                  {contract.target ? <div className="mt-3"><SponsorTargetStatus target={contract.target} /></div> : null}
                  <ul className="mt-2 grid gap-1 text-sm">
                    {contract.conditions.map((condition) => (
                      <li key={condition.id} className="flex justify-between gap-3">
                        <span className="min-w-0 text-[var(--color-text-muted)]">{describeSponsorCondition(condition, leagueCodes)}</span>
                        <Money value={Number(condition.amountEuro)} className="shrink-0 font-bold text-emerald-300" />
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-[var(--color-text-muted)]">
                    Bisher erhalten: <Money value={Number(contract.paidEuro)} className="font-bold text-white" />
                  </p>
                </article>
              ))}
            </div>
          ) : archive?.sponsors ? (
            <div className="grid gap-2 md:grid-cols-2">
              {archive.sponsors.main.map((sponsor) => (
                <article key={`m-${sponsor.name}`} className="surface-panel min-w-0 border-amber-500/40 p-4">
                  <p className="flex items-center gap-1.5 text-xs font-black text-amber-300"><Crown size={13} aria-hidden="true" />Hauptsponsor</p>
                  <p className="mt-1 text-lg font-black">{sponsor.name}</p>
                  {sponsor.amount !== null ? <Money value={sponsor.amount} className="text-sm font-bold text-emerald-300" /> : null}
                  {sponsor.detail ? <p className="mt-1 break-words text-xs text-[var(--color-text-muted)]">{sponsor.detail}</p> : null}
                </article>
              ))}
              {archive.sponsors.secondary.length ? (
                <article className="surface-panel min-w-0 p-4">
                  <p className="text-xs font-black text-[var(--color-text-muted)]">Nebensponsoren</p>
                  <ul className="mt-1 grid gap-2">
                    {archive.sponsors.secondary.map((sponsor) => (
                      <li key={`n-${sponsor.name}`} className="min-w-0 text-sm">
                        <span className="font-bold">{sponsor.name}</span>
                        {sponsor.amount !== null ? <> · <Money value={sponsor.amount} className="text-emerald-300" /></> : null}
                        {sponsor.detail ? <span className="block break-words text-xs text-[var(--color-text-muted)]">{sponsor.detail}</span> : null}
                      </li>
                    ))}
                  </ul>
                </article>
              ) : null}
            </div>
          ) : (
            <p className="surface-panel p-4 text-sm text-[var(--color-text-muted)]">Noch keine Sponsoren eingetragen.</p>
          )}
        </section>

        {view.races.length ? (
          <section className="min-w-0" aria-labelledby="rennen">
            <SectionTitle id="rennen" icon={<ListChecks size={18} aria-hidden="true" />}>Rennen für Rennen</SectionTitle>
            <div className="grid gap-2 lg:grid-cols-2">
              {view.races.map((group) => (
                <details key={group.raceId ?? "none"} className="surface-panel min-w-0 px-3">
                  <summary className="flex min-h-12 cursor-pointer items-center gap-3 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{group.title}</span>
                      {group.date ? <span className="block text-xs text-[var(--color-text-muted)]">{shortDate(group.date)}</span> : null}
                    </span>
                    <Money value={group.net} signed className={`shrink-0 font-black ${tone(group.net)}`} />
                  </summary>
                  <ul className="grid gap-1 pb-3">
                    {group.bookings.map((booking) => (
                      <li key={booking.id} className="flex items-start gap-2 text-sm">
                        <span className="min-w-0 flex-1">
                          {label(booking.type)}
                          <span className="block text-xs text-[var(--color-text-muted)]">{[booking.driver, booking.description !== label(booking.type) ? booking.description : null].filter(Boolean).join(" · ")}</span>
                        </span>
                        <Money value={booking.amount} signed className={`shrink-0 font-bold ${tone(booking.amount)}`} />
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          </section>
        ) : null}

        {view.categories.length ? (
          <section className="surface-panel min-w-0 p-4" aria-labelledby="statistik">
            <SectionTitle id="statistik" icon={<ReceiptText size={18} aria-hidden="true" />}>Wofür das Geld floss</SectionTitle>
            <ul className="grid gap-2.5">
              {view.categories.map((category) => (
                <li key={category.type} className="min-w-0 text-sm">
                  <span className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate">{label(category.type)} <span className="text-xs text-[var(--color-text-muted)]">· {category.count}×</span></span>
                    <Money value={category.total} signed className={`shrink-0 font-bold ${tone(category.total)}`} />
                  </span>
                  <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-800">
                    <span className={`block h-full rounded-full ${category.total < 0 ? "bg-rose-500" : "bg-emerald-500"}`} style={{ width: `${Math.max(2, (Math.abs(category.total) / maxCategory) * 100)}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {archive && archive.events.length ? (
          <section className="min-w-0" aria-labelledby="vorsaison">
            <SectionTitle id="vorsaison" icon={<PiggyBank size={18} aria-hidden="true" />}>Saison {archive.season} im Rückblick</SectionTitle>
            <div className="surface-panel min-w-0 p-3">
              <ul className="divide-y divide-[var(--color-border)]">
                {archive.events.map((event) => (
                  <li key={event.title} className="flex min-h-11 items-center gap-3 py-1.5 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{event.title}</span>
                      {event.date ? <span className="block text-xs text-[var(--color-text-muted)]">{shortDate(`${event.date}T12:00:00.000Z`)}</span> : null}
                    </span>
                    <Money value={event.value} signed className={`shrink-0 font-bold ${tone(event.value)}`} />
                  </li>
                ))}
                <li className="flex min-h-11 items-center gap-3 py-1.5 text-sm">
                  <span className="min-w-0 flex-1 font-black">Saison gesamt</span>
                  <Money value={archive.total} signed className={`shrink-0 font-black ${tone(archive.total)}`} />
                </li>
              </ul>
              <Link href={`/finance/archiv?saison=${archive.season}`} className="mt-2 flex min-h-11 items-center gap-2 text-sm font-bold text-[var(--color-primary)]">
                Ganze Saison {archive.season} im Finanzarchiv <ChevronRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </section>
        ) : null}
      </div>
    </AppLayout>
  );
}
