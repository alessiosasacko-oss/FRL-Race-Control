"use client";

import { useActionState, useMemo, useState, useTransition, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, CircleAlert, CircleDashed, Loader2, Minus, Plus, RefreshCcw, Wrench } from "lucide-react";
import TeamLogo from "@/components/teams/TeamLogo";
import { reconcileWeekendFinanceAction, saveFinanceDamageAction } from "@/lib/finance/actions";
import { toMillionsInput } from "@/lib/finance/market-values";
import { initialFinanceActionState } from "@/lib/finance/types";
import type { WeekendDriverRow, WeekendLeague, WeekendTeam } from "@/lib/finance/weekend-server";

type DamageKey = "frontWingDamage" | "underfloorDamage" | "sidepodDamage" | "rearWingDamage";
const damageParts: Array<[DamageKey, string]> = [["frontWingDamage", "Frontflügel"], ["underfloorDamage", "Unterboden"], ["sidepodDamage", "Seitenkasten"], ["rearWingDamage", "Heckflügel"]];

const shortLabel: Record<string, string> = {
  RACE_POSITION_REWARD: "Platz",
  POLE_REWARD: "Pole",
  FASTEST_LAP_REWARD: "Schnellste Runde",
  DNF_FEE: "DNF",
  DSQ_FEE: "DSQ",
  PIT_RETIREMENT_FEE: "Box-Aufgabe",
  DAMAGE_FEE: "Schaden",
  SUPER_LICENSE_FEE: "Superlizenz",
  PENALTY_POINTS_FINE: "Strafpunkte",
  PARTICIPATION_FEE: "Teilnahmegebühr",
};

function mio(euro: string | bigint, signed = true): string {
  const value = BigInt(euro);
  const sign = value > BigInt(0) ? "+" : value < BigInt(0) ? "−" : "";
  return `${signed ? sign : ""}${toMillionsInput(value < BigInt(0) ? -value : value)} Mio.`;
}

function tone(euro: string | bigint): string {
  const value = BigInt(euro);
  return value > BigInt(0) ? "text-emerald-300" : value < BigInt(0) ? "text-rose-300" : "text-slate-400";
}

const stateInfo: Record<WeekendLeague["state"], { label: string; className: string; icon: typeof CheckCircle2 }> = {
  missing: { label: "Kein Ergebnis", className: "text-slate-500", icon: CircleDashed },
  open: { label: "Offen", className: "text-amber-300", icon: CircleAlert },
  dirty: { label: "Neu abrechnen", className: "text-amber-300", icon: RefreshCcw },
  done: { label: "Abgerechnet", className: "text-emerald-300", icon: CheckCircle2 },
};

type TeamStyle = CSSProperties & { "--team": string };

function EntryChip({ entry }: { entry: WeekendDriverRow["entries"][number] }) {
  const positive = BigInt(entry.amountEuro) >= BigInt(0);
  const label = entry.type === "DAMAGE_FEE" ? entry.description.replace(/-Schaden$/, "") : shortLabel[entry.type] ?? entry.type;
  return (
    <span title={entry.description} className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[0.7rem] font-bold ${positive ? "bg-emerald-500/10 text-emerald-300" : "bg-rose-500/10 text-rose-300"}`}>
      {positive ? <Plus size={11} aria-hidden="true" /> : <Minus size={11} aria-hidden="true" />}
      {label} {mio(BigInt(entry.amountEuro) < BigInt(0) ? -BigInt(entry.amountEuro) : BigInt(entry.amountEuro), false)}
    </span>
  );
}

/** One driver: automatic +/− from the result, damage parts to tap. */
function DriverRow({ driver, prices, canEdit }: { driver: WeekendDriverRow; prices: Record<DamageKey, string>; canEdit: boolean }) {
  const router = useRouter();
  const [damage, setDamage] = useState(driver.damage);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const failed = driver.status === "DNF" || driver.status === "DSQ" || driver.status === "DNS" || driver.status === "RETIRED";

  function toggle(key: DamageKey) {
    const next = { ...damage, [key]: !damage[key] };
    setDamage(next);
    setError(null);
    startTransition(async () => {
      const form = new FormData();
      form.set("raceResultId", String(driver.raceResultId));
      for (const [part] of damageParts) if (next[part]) form.set(part, "on");
      const result = await saveFinanceDamageAction(initialFinanceActionState, form);
      if (result.status === "error") {
        setDamage(damage);
        setError(result.message);
      }
      router.refresh();
    });
  }

  return (
    <li className="grid min-w-0 gap-2 border-t border-white/5 px-3 py-2.5 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="flex min-w-0 items-start gap-3">
        <span className="w-9 shrink-0 pt-0.5 text-center text-sm font-black tabular-nums text-slate-300">{driver.position ? `P${driver.position}` : "–"}</span>
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate font-bold text-white">{driver.driverName}</span>
            {failed ? <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[0.65rem] font-black text-rose-300">{driver.status === "RETIRED" ? "BOX" : driver.status}</span> : null}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            {driver.entries.length ? driver.entries.map((entry) => <EntryChip key={entry.key} entry={entry} />) : <span className="text-xs text-slate-500">Keine Buchung</span>}
          </div>
          {canEdit ? (
            <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={`Schäden von ${driver.driverName}`}>
              {damageParts.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggle(key)}
                  disabled={pending}
                  aria-pressed={damage[key]}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition ${damage[key] ? "border-rose-500/60 bg-rose-500/15 text-rose-200" : "border-slate-700 text-slate-400 hover:border-slate-500 hover:text-slate-200"}`}
                >
                  <Wrench size={12} aria-hidden="true" />{label}<span className="font-normal opacity-75">−{toMillionsInput(prices[key])}</span>
                </button>
              ))}
              {pending ? <Loader2 size={16} className="ml-1 self-center animate-spin text-slate-400" aria-label="Wird gespeichert" /> : null}
            </div>
          ) : null}
          {error ? <p className="mt-1 text-xs text-rose-300" role="alert">{error}</p> : null}
        </div>
      </div>
      <span className={`pl-12 text-right text-sm font-black tabular-nums sm:pl-0 ${tone(driver.netEuro)}`}>{mio(driver.netEuro)}</span>
    </li>
  );
}

function LeagueView({ league, teams, prices, canEdit }: { league: WeekendLeague; teams: Map<number, WeekendTeam>; prices: Record<DamageKey, string>; canEdit: boolean }) {
  const groups = useMemo(() => {
    const byTeam = new Map<number, WeekendDriverRow[]>();
    for (const driver of league.drivers) {
      const key = driver.organizationId ?? 0;
      byTeam.set(key, [...(byTeam.get(key) ?? []), driver]);
    }
    const totals = new Map(league.teamTotals.map((total) => [total.organizationId, total]));
    return [...byTeam.entries()]
      .map(([organizationId, drivers]) => ({ organizationId, drivers, total: totals.get(organizationId) ?? null, teamEntries: league.teamEntries.filter((entry) => entry.organizationId === organizationId) }))
      .sort((left, right) => Number(BigInt(right.total?.netEuro ?? "0") - BigInt(left.total?.netEuro ?? "0")));
  }, [league]);

  if (league.state === "missing") return <p className="rounded-2xl border border-dashed border-slate-700 p-5 text-sm text-slate-400">In {league.code} ist für dieses Wochenende noch kein Rennergebnis veröffentlicht.</p>;
  return (
    <div className="min-w-0 space-y-3">
      {!league.ready ? <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">{league.message}</p> : null}
      <div className="grid min-w-0 gap-3 xl:grid-cols-2">
        {groups.map((group) => {
          const team = teams.get(group.organizationId);
          return (
            <section key={group.organizationId} style={{ "--team": team?.color ?? "#64748b" } as TeamStyle} className="min-w-0 overflow-hidden rounded-2xl border border-white/[0.07] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--team)_12%,transparent),transparent_70px),var(--color-card)]">
              <header className="flex min-w-0 items-center gap-3 border-l-4 border-[var(--team)] px-3 py-2.5">
                {team ? <TeamLogo logoUrl={team.logoUrl} teamName={team.name} shortName={team.shortName} primaryColor={team.color} size="md" /> : null}
                <div className="min-w-0 flex-1">
                  <h3 className="truncate font-black uppercase text-white">{team?.name ?? "Ohne Team"}</h3>
                  {group.total ? <p className="text-xs text-slate-400"><span className="text-emerald-300">+{toMillionsInput(group.total.incomeEuro)}</span> · <span className="text-rose-300">−{toMillionsInput(BigInt(group.total.expensesEuro) < BigInt(0) ? -BigInt(group.total.expensesEuro) : BigInt(group.total.expensesEuro))}</span> Mio.</p> : null}
                </div>
                {group.total ? <span className={`shrink-0 text-lg font-black tabular-nums ${tone(group.total.netEuro)}`}>{mio(group.total.netEuro)}</span> : null}
              </header>
              <ul>
                {group.drivers.map((driver) => <DriverRow key={driver.raceResultId} driver={driver} prices={prices} canEdit={canEdit} />)}
                {group.teamEntries.length ? (
                  <li className="flex flex-wrap items-center gap-1 border-t border-white/5 px-3 py-2 pl-[3.75rem] text-xs text-slate-400">
                    Team: {group.teamEntries.map((entry) => <EntryChip key={entry.key} entry={{ key: entry.key, type: entry.type, amountEuro: entry.amountEuro, description: entry.description }} />)}
                  </li>
                ) : null}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** Rennwochenende abrechnen: leagues as tabs, teams with logos, drivers with +/− and damage toggles. */
export default function WeekendFinanceBoard({ raceId, raceLabel, leagues, teams, prices, canEdit }: {
  raceId: number;
  raceLabel: string;
  leagues: WeekendLeague[];
  teams: WeekendTeam[];
  prices: Record<DamageKey, string>;
  canEdit: boolean;
}) {
  const firstOpen = leagues.find((league) => league.state === "open" || league.state === "dirty") ?? leagues.find((league) => league.state !== "missing") ?? leagues[0];
  const [active, setActive] = useState<number | undefined>(firstOpen?.id);
  const [state, action, pending] = useActionState(reconcileWeekendFinanceAction, initialFinanceActionState);
  const teamMap = useMemo(() => new Map(teams.map((team) => [team.id, team])), [teams]);
  const league = leagues.find((entry) => entry.id === active) ?? firstOpen;
  const pendingLeagues = leagues.filter((entry) => entry.ready && (entry.state === "open" || entry.state === "dirty"));

  // Weekend total per team across all leagues.
  const weekend = useMemo(() => {
    const sums = new Map<number, bigint>();
    for (const entry of leagues) for (const total of entry.teamTotals) sums.set(total.organizationId, (sums.get(total.organizationId) ?? BigInt(0)) + BigInt(total.netEuro));
    return [...sums.entries()].map(([organizationId, net]) => ({ organizationId, net })).sort((left, right) => Number(right.net - left.net));
  }, [leagues]);

  return (
    <div className="min-w-0 space-y-5 pb-4">
      {weekend.length ? (
        <section aria-label="Wochenende gesamt" className="min-w-0">
          <h2 className="mb-2 text-sm font-black uppercase tracking-wider text-slate-400">{raceLabel} · alle Ligen</h2>
          <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
            {weekend.map((entry) => {
              const team = teamMap.get(entry.organizationId);
              return (
                <div key={entry.organizationId} className="flex min-w-0 items-center gap-2 rounded-xl border border-white/[0.07] bg-[var(--color-card)] px-2.5 py-2">
                  {team ? <TeamLogo logoUrl={team.logoUrl} teamName={team.name} shortName={team.shortName} primaryColor={team.color} size="sm" /> : null}
                  <span className="min-w-0 flex-1 truncate text-xs font-bold text-slate-300">{team?.name ?? "Team"}</span>
                  <span className={`shrink-0 text-sm font-black tabular-nums ${tone(entry.net)}`}>{mio(entry.net)}</span>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      <nav aria-label="Liga wählen" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {leagues.map((entry) => {
          const info = stateInfo[entry.state];
          const Icon = info.icon;
          return (
            <button key={entry.id} type="button" onClick={() => setActive(entry.id)} aria-pressed={entry.id === league?.id} className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border px-3 text-sm font-black ${entry.id === league?.id ? "border-sky-400/60 bg-sky-500/15 text-white" : "border-slate-700 text-slate-300 hover:bg-slate-800"}`}>
              {entry.code}<Icon size={15} className={info.className} aria-label={info.label} />
            </button>
          );
        })}
      </nav>

      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
        <span><span className="font-bold text-emerald-300">+</span> Platz, Pole und schnellste Runde kommen automatisch aus dem Ergebnis</span>
        <span><span className="font-bold text-rose-300">−</span> DNF, DSQ, Box-Aufgabe aus dem Status · Schäden antippen</span>
      </p>

      {league ? <LeagueView league={league} teams={teamMap} prices={prices} canEdit={canEdit} /> : null}

      {canEdit ? (
        <form action={action} className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 rounded-2xl border border-slate-700 bg-[var(--color-card)]/95 p-2.5 shadow-2xl backdrop-blur lg:bottom-[4.5rem] lg:p-3">
          <input type="hidden" name="raceId" value={raceId} />
          {state.status !== "idle" ? <p role="status" className={`mb-2 text-sm font-bold ${state.status === "success" ? "text-emerald-300" : "text-amber-300"}`}>{state.message}</p> : null}
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
            <button name="leagueId" value={league?.id ?? ""} disabled={pending || !league?.ready || league.state === "done"} className="min-h-11 rounded-xl border border-slate-700 px-3 text-sm font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-40 sm:px-4">
              {league?.state === "done" ? <><CheckCircle2 size={15} className="mr-1 inline text-emerald-300" />{league.code}</> : <>Nur {league?.code ?? ""}<span className="hidden sm:inline"> abrechnen</span></>}
            </button>
            <button disabled={pending || pendingLeagues.length === 0} className="wizard-primary-button min-h-11 min-w-0 px-3 sm:px-4">
              {pending ? <Loader2 size={17} className="animate-spin" /> : <CheckCircle2 size={17} />}
              <span className="truncate">{pendingLeagues.length ? <>Wochenende abrechnen<span className="hidden sm:inline"> ({pendingLeagues.map((entry) => entry.code).join(", ")})</span></> : "Alles abgerechnet"}</span>
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
