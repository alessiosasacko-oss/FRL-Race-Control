"use client";

import { useEffect, useMemo, useState } from "react";
import { useLiveActionState as useActionState } from "@/components/live/useLiveActionState";
import FormMessage from "@/components/ui/FormMessage";
import { bookSponsorPayoutsAction, removeSponsorContractAction, saveSponsorDealAction } from "@/lib/finance/sponsor-actions";
import { formatMarketValue, toMillionsInput } from "@/lib/finance/market-values";
import {
  describeSponsorCondition,
  newSponsorConditionId,
  SPONSOR_CONDITION_KINDS,
  sponsorConditionInfo,
  type SponsorConditionKind,
} from "@/lib/finance/sponsors";
import { initialFinanceActionState } from "@/lib/finance/types";
import { BadgeEuro, CheckCircle2, Clock3, Crown, Handshake, Pencil, Plus, Trash2, Trophy, X } from "lucide-react";

const fieldClass = "form-control mt-2 min-h-11 w-full";

export type GoalView = {
  id: string;
  kind: SponsorConditionKind;
  amountEuro: string;
  maxPosition: number | null;
  leagueId: number | null;
  paidCount: number;
  paidEuro: string;
  dueCount: number;
  dueEuro: string;
  current: string | null;
};
export type DealView = {
  id: number;
  sponsorName: string;
  organizationId: number;
  tier: "MAIN" | "SECONDARY";
  notes: string | null;
  active: boolean;
  goals: GoalView[];
  paidEuro: string;
};
export type PayoutView = { key: string; organizationId: number; amountEuro: string; description: string; seasonEnd: boolean };
type Team = { id: number; name: string; shortName: string; color: string };
type League = { id: number; code: string };

function useCloseOnSuccess(state: { status: string }, onDone?: () => void) {
  useEffect(() => {
    if (state.status === "success") onDone?.();
  }, [state, onDone]);
}

const money = (euro: string | bigint) => formatMarketValue(euro);

/* ------------------------------------------------------------------ Dialog */

type GoalRow = { key: string; id: string; kind: SponsorConditionKind; maxPosition: string; leagueId: string; amount: string };

const quickGoals: Array<{ label: string; kind: SponsorConditionKind; maxPosition: number | null }> = [
  { label: "KWM", kind: "TEAM_CHAMPIONSHIP", maxPosition: 1 },
  { label: "TCWM", kind: "GLOBAL_TEAM_CHAMPIONSHIP", maxPosition: 1 },
  { label: "Fahrer-WM", kind: "DRIVER_CHAMPIONSHIP", maxPosition: 1 },
  { label: "Rennsieg", kind: "RACE_FINISH", maxPosition: 1 },
  { label: "Podium", kind: "RACE_FINISH", maxPosition: 3 },
  { label: "Pole", kind: "POLE", maxPosition: null },
  { label: "Schnellste Runde", kind: "FASTEST_LAP", maxPosition: null },
  { label: "Grundbetrag", kind: "BASE", maxPosition: null },
];

const kindOptionLabel: Record<SponsorConditionKind, string> = {
  BASE: "Grundbetrag (einmalig)",
  RACE_FINISH: "Rennergebnis (pro Rennen)",
  POLE: "Pole Position (pro Quali)",
  FASTEST_LAP: "Schnellste Runde (pro Rennen)",
  DRIVER_CHAMPIONSHIP: "Fahrer-WM (Saisonende)",
  TEAM_CHAMPIONSHIP: "KWM – Konstrukteurs-WM (Saisonende)",
  GLOBAL_TEAM_CHAMPIONSHIP: "TCWM – Teamchef-WM gesamt (Saisonende)",
};

function newGoal(kind: SponsorConditionKind, maxPosition: number | null): GoalRow {
  const id = newSponsorConditionId();
  return { key: id, id, kind, maxPosition: maxPosition ? String(maxPosition) : "", leagueId: "", amount: "" };
}

function SponsorDialog({ seasonId, teams, leagues, sponsorNames, deal, defaultTeamId, onClose }: {
  seasonId: number;
  teams: Team[];
  leagues: League[];
  sponsorNames: string[];
  deal?: DealView;
  defaultTeamId?: number;
  onClose: () => void;
}) {
  const [state, action, pending] = useActionState(saveSponsorDealAction, initialFinanceActionState);
  useCloseOnSuccess(state, onClose);
  const [tier, setTier] = useState<"MAIN" | "SECONDARY">(deal?.tier ?? "MAIN");
  const [goals, setGoals] = useState<GoalRow[]>(() => deal
    ? deal.goals.map((goal) => ({ key: goal.id, id: goal.id, kind: goal.kind, maxPosition: goal.maxPosition ? String(goal.maxPosition) : "", leagueId: goal.leagueId ? String(goal.leagueId) : "", amount: toMillionsInput(goal.amountEuro) }))
    : [newGoal("TEAM_CHAMPIONSHIP", 1)]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const update = (key: string, patch: Partial<GoalRow>) => setGoals((current) => current.map((goal) => goal.key === key ? { ...goal, ...patch } : goal));

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 p-3 backdrop-blur-sm sm:p-8" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="sponsor-dialog-title" className="mx-auto w-full max-w-2xl rounded-3xl border border-slate-700 bg-[var(--color-card)] p-5 shadow-2xl sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-xl bg-sky-500/15 text-sky-300"><Handshake size={22} /></span><h2 id="sponsor-dialog-title" className="text-xl font-black text-white">{deal ? "Sponsor bearbeiten" : "Sponsor hinzufügen"}</h2></div>
          <button type="button" onClick={onClose} aria-label="Schließen" className="grid size-11 place-items-center rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800"><X size={18} /></button>
        </div>

        <form action={action} className="mt-6 space-y-5">
          {deal ? <input type="hidden" name="contractId" value={deal.id} /> : null}
          <input type="hidden" name="seasonId" value={seasonId} />
          <input type="hidden" name="tier" value={tier} />

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="master-label">Sponsor
              <input name="sponsorName" required minLength={2} maxLength={120} list="sponsor-names" defaultValue={deal?.sponsorName ?? ""} placeholder="z. B. META" autoFocus className={fieldClass} />
              <datalist id="sponsor-names">{sponsorNames.map((name) => <option key={name} value={name} />)}</datalist>
            </label>
            <label className="master-label">Team
              <select name="organizationId" required defaultValue={deal?.organizationId ?? defaultTeamId ?? teams[0]?.id} className={fieldClass}>
                {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
              </select>
            </label>
          </div>

          <fieldset>
            <legend className="master-label">Art</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {([["MAIN", "Hauptsponsor"], ["SECONDARY", "Nebensponsor"]] as const).map(([value, label]) => (
                <button key={value} type="button" onClick={() => setTier(value)} aria-pressed={tier === value} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-bold ${tier === value ? "border-amber-400/60 bg-amber-500/15 text-amber-200" : "border-slate-700 text-slate-300 hover:bg-slate-800"}`}>
                  {value === "MAIN" ? <Crown size={15} /> : null}{label}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="master-label">Ziele & Geld</legend>
            {goals.map((goal) => {
              const info = sponsorConditionInfo[goal.kind];
              return (
                <div key={goal.key} className="rounded-2xl border border-slate-800 bg-slate-950/40 p-3">
                  <input type="hidden" name="goalId" value={goal.id} />
                  {!info.needsPosition ? <input type="hidden" name="goalMaxPosition" value="" /> : null}
                  {!info.perLeague ? <input type="hidden" name="goalLeagueId" value="" /> : null}
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="master-label min-w-[12rem] flex-[2_1_12rem]">Ziel
                      <select name="goalKind" value={goal.kind} onChange={(event) => {
                        const kind = event.target.value as SponsorConditionKind;
                        update(goal.key, { kind, maxPosition: sponsorConditionInfo[kind].needsPosition ? goal.maxPosition || "1" : "", leagueId: sponsorConditionInfo[kind].perLeague ? goal.leagueId : "" });
                      }} className={fieldClass}>
                        {SPONSOR_CONDITION_KINDS.map((kind) => <option key={kind} value={kind}>{kindOptionLabel[kind]}</option>)}
                      </select>
                    </label>
                    {info.needsPosition ? (
                      <label className="master-label w-24 flex-none">Platz
                        <input name="goalMaxPosition" type="number" min="1" max="99" required value={goal.maxPosition} onChange={(event) => update(goal.key, { maxPosition: event.target.value })} className={`${fieldClass} text-center`} />
                      </label>
                    ) : null}
                    {info.perLeague ? (
                      <label className="master-label w-28 flex-none">Liga
                        <select name="goalLeagueId" value={goal.leagueId} onChange={(event) => update(goal.key, { leagueId: event.target.value })} className={fieldClass}>
                          <option value="">Alle</option>
                          {leagues.map((league) => <option key={league.id} value={league.id}>{league.code}</option>)}
                        </select>
                      </label>
                    ) : null}
                    <label className="master-label w-36 flex-none">Betrag (Mio. €)
                      <input name="goalAmountMillions" inputMode="decimal" required value={goal.amount} onChange={(event) => update(goal.key, { amount: event.target.value })} placeholder="30" className={`${fieldClass} text-right tabular-nums`} />
                    </label>
                    <button type="button" onClick={() => setGoals((current) => current.filter((item) => item.key !== goal.key))} disabled={goals.length === 1} aria-label="Ziel entfernen" className="grid size-11 flex-none place-items-center rounded-xl border border-slate-700 text-slate-400 hover:border-rose-500/50 hover:text-rose-300 disabled:opacity-30"><Trash2 size={16} /></button>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">{info.needsPosition && info.seasonEnd ? `P${Number(goal.maxPosition) || 1} oder besser zählt. ` : ""}{info.hint}</p>
                </div>
              );
            })}
            <div className="flex flex-wrap gap-2">
              {quickGoals.map((quick) => (
                <button key={quick.label} type="button" disabled={goals.length >= 30} onClick={() => setGoals((current) => [...current, newGoal(quick.kind, quick.maxPosition)])} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-blue-500/40 px-3 text-sm font-bold text-blue-200 hover:bg-blue-500/10"><Plus size={14} />{quick.label}</button>
              ))}
            </div>
          </fieldset>

          <label className="master-label">Notiz (optional)<input name="notes" maxLength={500} defaultValue={deal?.notes ?? ""} placeholder="z. B. Vertrag über 2 Saisons" className={fieldClass} /></label>

          <FormMessage state={state} />
          <div className="grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)]">
            <button type="button" onClick={onClose} className="min-h-11 rounded-xl border border-slate-700 px-5 font-bold text-slate-300 hover:bg-slate-800">Abbrechen</button>
            <button disabled={pending || teams.length === 0} className="wizard-primary-button min-h-11 w-full"><Handshake size={17} />{deal ? "Speichern" : "Sponsor hinzufügen"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- Card */

function GoalStatus({ goal }: { goal: GoalView }) {
  const info = sponsorConditionInfo[goal.kind];
  const once = goal.kind === "BASE" || info.seasonEnd;
  if (once && goal.paidCount > 0) return <span className="inline-flex items-center gap-1 text-emerald-300"><CheckCircle2 size={13} />ausgezahlt</span>;
  if (once && goal.dueCount > 0) return <span className="inline-flex items-center gap-1 text-amber-300"><Trophy size={13} />{info.seasonEnd ? "erreicht – Auszahlung zum Saisonende" : "fällig"}</span>;
  if (!once) {
    const parts = [goal.paidCount > 0 ? `${goal.paidCount}× ausgezahlt` : null, goal.dueCount > 0 ? `${goal.dueCount}× fällig` : null].filter(Boolean);
    return <span className={goal.dueCount > 0 ? "text-amber-300" : goal.paidCount > 0 ? "text-emerald-300" : "text-slate-500"}>{parts.length > 0 ? parts.join(" · ") : "pro Treffer · noch keiner"}</span>;
  }
  return <span className="inline-flex items-center gap-1 text-slate-400"><Clock3 size={13} />{goal.current ?? "offen"}</span>;
}

function RemoveButton({ deal }: { deal: DealView }) {
  const [state, action, pending] = useActionState(removeSponsorContractAction, initialFinanceActionState);
  const [confirming, setConfirming] = useState(false);
  if (!confirming) return <button type="button" onClick={() => setConfirming(true)} aria-label={`${deal.sponsorName} entfernen`} className="grid size-10 place-items-center rounded-xl border border-slate-700 text-slate-400 hover:border-rose-500/50 hover:text-rose-300"><Trash2 size={15} /></button>;
  return (
    <form action={action} className="absolute inset-x-3 top-3 z-10 space-y-2 rounded-2xl border border-rose-500/40 bg-slate-950 p-3 shadow-xl">
      <input type="hidden" name="contractId" value={deal.id} />
      <p className="text-sm font-bold text-white">{deal.sponsorName} wirklich entfernen?</p>
      <div className="flex gap-2">
        <button disabled={pending} className="min-h-10 flex-1 rounded-xl bg-rose-600 px-3 text-sm font-bold text-white hover:bg-rose-500">Entfernen</button>
        <button type="button" onClick={() => setConfirming(false)} className="min-h-10 flex-1 rounded-xl border border-slate-700 px-3 text-sm text-slate-300">Abbrechen</button>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

function SponsorCard({ deal, team, leagueCodes, canEdit, onEdit }: { deal: DealView; team?: Team; leagueCodes: Map<number, string>; canEdit: boolean; onEdit: () => void }) {
  const color = team?.color ?? "#64748b";
  return (
    <article className={`relative flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-[var(--color-card)] ${deal.tier === "MAIN" ? "border-amber-500/30" : "border-slate-800"} ${deal.active ? "" : "opacity-55"}`}>
      <div className="h-1.5" style={{ backgroundColor: color }} />
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {deal.tier === "MAIN"
              ? <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-black uppercase tracking-wider text-amber-300"><Crown size={12} />Hauptsponsor</span>
              : <span className="inline-flex rounded-md bg-slate-700/50 px-2 py-0.5 text-[11px] font-black uppercase tracking-wider text-slate-300">Nebensponsor</span>}
            <h3 className="mt-2 truncate text-2xl font-black uppercase tracking-tight text-white">{deal.sponsorName}</h3>
            <p className="mt-1 flex items-center gap-2 text-sm text-slate-300"><span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} /><span className="truncate">{team?.name ?? "Team"}</span>{deal.active ? null : <span className="text-xs text-slate-500">· beendet</span>}</p>
          </div>
          {canEdit ? <div className="flex shrink-0 gap-2"><button type="button" onClick={onEdit} aria-label={`${deal.sponsorName} bearbeiten`} className="grid size-10 place-items-center rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800"><Pencil size={15} /></button><RemoveButton deal={deal} /></div> : null}
        </div>

        <ul className="mt-4 space-y-2">
          {deal.goals.map((goal) => (
            <li key={goal.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-950/50 px-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate font-black text-white">{describeSponsorCondition({ id: goal.id, kind: goal.kind, amountEuro: BigInt(goal.amountEuro), maxPosition: goal.maxPosition, leagueId: goal.leagueId }, leagueCodes)}</p>
                <p className="mt-0.5 text-xs"><GoalStatus goal={goal} /></p>
              </div>
              <p className="shrink-0 text-lg font-black tabular-nums text-emerald-300">{money(goal.amountEuro)}</p>
            </li>
          ))}
        </ul>

        <div className="mt-auto flex items-center justify-between gap-3 border-t border-slate-800 pt-3 text-sm">
          <span className="text-slate-500">{deal.notes ?? "Ausgezahlt"}</span>
          <span className="font-bold tabular-nums text-slate-200">{deal.notes ? `Ausgezahlt ${money(deal.paidEuro)}` : money(deal.paidEuro)}</span>
        </div>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ Board */

export function SponsorBoard({ seasonId, seasonName, deals, teams, leagues, sponsorNames, summary, canEdit }: {
  seasonId: number;
  seasonName: string;
  deals: DealView[];
  teams: Team[];
  leagues: League[];
  sponsorNames: string[];
  summary: { deals: number; main: number; paidEuro: string; dueEuro: string };
  canEdit: boolean;
}) {
  const [dialog, setDialog] = useState<{ deal?: DealView; teamId?: number } | null>(null);
  const [filter, setFilter] = useState<number | "all">("all");
  const leagueCodes = useMemo(() => new Map(leagues.map((league) => [league.id, league.code])), [leagues]);
  const teamById = useMemo(() => new Map(teams.map((team) => [team.id, team])), [teams]);
  const visible = deals
    .filter((deal) => filter === "all" || deal.organizationId === filter)
    .sort((left, right) => Number(right.active) - Number(left.active) || (left.tier === right.tier ? 0 : left.tier === "MAIN" ? -1 : 1) || (teamById.get(left.organizationId)?.name ?? "").localeCompare(teamById.get(right.organizationId)?.name ?? "", "de"));
  const withoutSponsor = teams.filter((team) => !deals.some((deal) => deal.active && deal.organizationId === team.id));
  const closeDialog = useMemo(() => () => setDialog(null), []);

  return (
    <section className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-black uppercase tracking-wide text-white">Sponsoren · {seasonName}</h2>
        {canEdit ? <button type="button" onClick={() => setDialog({})} disabled={teams.length === 0} className="wizard-primary-button min-h-11 px-5"><Plus size={18} />Sponsor hinzufügen</button> : null}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Aktive Sponsoren", value: String(summary.deals), tone: "text-white" },
          { label: "Hauptsponsoren", value: String(summary.main), tone: "text-amber-300" },
          { label: "Ausgezahlt", value: money(summary.paidEuro), tone: "text-emerald-300" },
          { label: "Jetzt fällig", value: money(summary.dueEuro), tone: BigInt(summary.dueEuro) > BigInt(0) ? "text-amber-300" : "text-slate-400" },
        ].map((tile) => (
          <div key={tile.label} className="rounded-2xl border border-slate-800 bg-[var(--color-card)] p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{tile.label}</p>
            <p className={`mt-2 text-2xl font-black tabular-nums ${tile.tone}`}>{tile.value}</p>
          </div>
        ))}
      </div>

      {deals.length > 0 ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button type="button" onClick={() => setFilter("all")} className={`min-h-10 shrink-0 rounded-full border px-4 text-sm font-bold ${filter === "all" ? "border-blue-500/60 bg-blue-500/15 text-white" : "border-slate-800 text-slate-400"}`}>Alle Teams</button>
          {teams.filter((team) => deals.some((deal) => deal.organizationId === team.id)).map((team) => (
            <button key={team.id} type="button" onClick={() => setFilter(team.id)} className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-bold ${filter === team.id ? "border-blue-500/60 bg-blue-500/15 text-white" : "border-slate-800 text-slate-400"}`}><span className="size-2.5 rounded-full" style={{ backgroundColor: team.color }} />{team.shortName}</button>
          ))}
        </div>
      ) : null}

      {visible.length > 0 ? (
        <div className="grid min-w-0 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {visible.map((deal) => <SponsorCard key={deal.id} deal={deal} team={teamById.get(deal.organizationId)} leagueCodes={leagueCodes} canEdit={canEdit} onEdit={() => setDialog({ deal })} />)}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-700 p-8 text-center">
          <Handshake className="mx-auto text-slate-500" size={32} />
          <p className="mt-3 font-bold text-white">Noch keine Sponsoren in {seasonName}</p>
          <p className="mt-1 text-sm text-slate-400">{canEdit ? "Lege oben mit „Sponsor hinzufügen“ den ersten Sponsor an – z. B. META, Ziel KWM P2, 30 Mio. €." : "Sponsoren legen Inhaber und Co-Inhaber an."}</p>
        </div>
      )}

      {withoutSponsor.length > 0 && deals.length > 0 ? (
        <p className="text-sm text-slate-500">Ohne Sponsor: {withoutSponsor.map((team, index) => (
          <span key={team.id}>{index > 0 ? ", " : ""}{canEdit ? <button type="button" onClick={() => setDialog({ teamId: team.id })} className="font-semibold text-slate-300 underline-offset-2 hover:underline">{team.name}</button> : team.name}</span>
        ))}</p>
      ) : null}

      {dialog ? <SponsorDialog seasonId={seasonId} teams={teams} leagues={leagues} sponsorNames={sponsorNames} deal={dialog.deal} defaultTeamId={dialog.teamId} onClose={closeDialog} /> : null}
    </section>
  );
}

/* ---------------------------------------------------------------- Auszahlung */

export function SponsorPayoutPanel({ seasonId, due, dueSeasonEnd, teamNames }: { seasonId: number; due: PayoutView[]; dueSeasonEnd: PayoutView[]; teamNames: Record<number, string> }) {
  const [state, action, pending] = useActionState(bookSponsorPayoutsAction, initialFinanceActionState);
  const [seasonEnd, setSeasonEnd] = useState(false);
  const shown = seasonEnd ? [...due, ...dueSeasonEnd] : due;
  const total = shown.reduce((sum, payout) => sum + BigInt(payout.amountEuro), BigInt(0));
  return (
    <details className="master-card min-w-0" open={due.length > 0}>
      <summary className="flex min-h-11 cursor-pointer items-center gap-3 font-bold text-white"><BadgeEuro className="text-emerald-400" />Sponsorgelder auszahlen <span className="font-normal text-slate-400">· {due.length} fällig{dueSeasonEnd.length > 0 ? ` · ${dueSeasonEnd.length} zum Saisonende` : ""}</span></summary>
      <p className="mt-3 text-sm text-slate-400">Berechnet aus veröffentlichten Ergebnissen. Jede Prämie wird nur einmal gebucht – nach jedem Rennwochenende einfach erneut auszahlen.</p>
      <ul className="mt-4 max-h-80 divide-y divide-slate-800 overflow-y-auto rounded-2xl border border-slate-800">
        {shown.map((payout) => (
          <li key={payout.key} className="flex items-baseline justify-between gap-3 px-3 py-2 text-sm">
            <span className="min-w-0"><span className="font-bold text-white">{teamNames[payout.organizationId] ?? "Team"}</span><span className="text-slate-400"> · {payout.description}</span></span>
            <span className="shrink-0 font-black tabular-nums text-emerald-300">+{money(payout.amountEuro)}</span>
          </li>
        ))}
        {shown.length === 0 ? <li className="px-3 py-4 text-sm text-slate-400">Aktuell ist nichts fällig.</li> : null}
      </ul>
      <form action={action} className="mt-4 space-y-3">
        <input type="hidden" name="seasonId" value={seasonId} />
        <label className="flex min-h-11 items-start gap-3 rounded-xl border border-violet-500/30 bg-violet-500/5 px-3 py-2 text-sm text-slate-300">
          <input type="checkbox" name="includeSeasonEnd" checked={seasonEnd} onChange={(event) => setSeasonEnd(event.target.checked)} className="mt-0.5 size-5 shrink-0 accent-violet-500" />
          <span>Saison ist beendet – auch Fahrer-WM, KWM und TCWM auszahlen. Erst anhaken, wenn die Tabellen final sind.</span>
        </label>
        <FormMessage state={state} />
        <button disabled={pending || shown.length === 0} className="wizard-primary-button min-h-11 w-full"><BadgeEuro size={17} />{shown.length > 0 ? `${shown.length} Zahlung(en) über ${money(total)} buchen` : "Nichts zu buchen"}</button>
      </form>
    </details>
  );
}
