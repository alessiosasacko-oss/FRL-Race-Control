"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useLiveActionState as useActionState } from "@/components/live/useLiveActionState";
import FormMessage from "@/components/ui/FormMessage";
import { assignSponsorAction, bookSponsorPayoutsAction, removeSponsorAction, saveSponsorAction } from "@/lib/finance/sponsor-actions";
import { formatMarketValue, toMillionsInput } from "@/lib/finance/market-values";
import {
  describeSponsorCondition,
  newSponsorConditionId,
  SPONSOR_CONDITION_KINDS,
  sponsorConditionInfo,
  type SponsorConditionKind,
} from "@/lib/finance/sponsors";
import { initialFinanceActionState } from "@/lib/finance/types";
import { BadgeEuro, CheckCircle2, Clock3, Crown, Handshake, Pencil, Plus, Star, Trash2, Trophy, Unlink, X } from "lucide-react";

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
export type SponsorView = {
  id: number;
  name: string;
  tier: "MAIN" | "SECONDARY";
  notes: string | null;
  goals: GoalView[];
  organizationId: number | null;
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

function SponsorDialog({ leagues, sponsor, defaultTier, onClose }: {
  leagues: League[];
  sponsor?: SponsorView;
  defaultTier: "MAIN" | "SECONDARY";
  onClose: () => void;
}) {
  const [state, action, pending] = useActionState(saveSponsorAction, initialFinanceActionState);
  useCloseOnSuccess(state, onClose);
  const [tier, setTier] = useState<"MAIN" | "SECONDARY">(sponsor?.tier ?? defaultTier);
  const [goals, setGoals] = useState<GoalRow[]>(() => sponsor
    ? sponsor.goals.map((goal) => ({ key: goal.id, id: goal.id, kind: goal.kind, maxPosition: goal.maxPosition ? String(goal.maxPosition) : "", leagueId: goal.leagueId ? String(goal.leagueId) : "", amount: toMillionsInput(goal.amountEuro) }))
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
          <div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-xl bg-sky-500/15 text-sky-300"><Handshake size={22} /></span><div><h2 id="sponsor-dialog-title" className="text-xl font-black text-white">{sponsor ? "Sponsor bearbeiten" : "Sponsor hinzufügen"}</h2><p className="text-xs text-slate-400">Das Team wird später zugewiesen, wenn ein Teamchef ihn ausgesucht hat.</p></div></div>
          <button type="button" onClick={onClose} aria-label="Schließen" className="grid size-11 shrink-0 place-items-center rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800"><X size={18} /></button>
        </div>

        <form action={action} className="mt-6 space-y-5">
          {sponsor ? <input type="hidden" name="sponsorId" value={sponsor.id} /> : null}
          <input type="hidden" name="tier" value={tier} />

          <label className="master-label block">Sponsor
            <input name="name" required minLength={2} maxLength={120} defaultValue={sponsor?.name ?? ""} placeholder="z. B. META" autoFocus className={fieldClass} />
          </label>

          <fieldset>
            <legend className="master-label">Art</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {([["MAIN", "Hauptsponsor"], ["SECONDARY", "Nebensponsor"]] as const).map(([value, label]) => (
                <button key={value} type="button" onClick={() => setTier(value)} aria-pressed={tier === value} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-bold ${tier === value ? "border-amber-400/60 bg-amber-500/15 text-amber-200" : "border-slate-700 text-slate-300 hover:bg-slate-800"}`}>
                  {value === "MAIN" ? <Crown size={15} /> : <Star size={15} />}{label}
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

          <label className="master-label block">Notiz (optional)<input name="notes" maxLength={500} defaultValue={sponsor?.notes ?? ""} placeholder="z. B. nur für F1-Teams" className={fieldClass} /></label>

          <FormMessage state={state} />
          <div className="grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)]">
            <button type="button" onClick={onClose} className="min-h-11 rounded-xl border border-slate-700 px-5 font-bold text-slate-300 hover:bg-slate-800">Abbrechen</button>
            <button disabled={pending} className="wizard-primary-button min-h-11 w-full"><Handshake size={17} />{sponsor ? "Speichern" : "Sponsor anlegen"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- Card */

function GoalStatus({ goal, assigned }: { goal: GoalView; assigned: boolean }) {
  if (!assigned) return <span className="text-slate-500">{sponsorConditionInfo[goal.kind].seasonEnd ? "Saisonende" : goal.kind === "BASE" ? "einmalig" : "pro Treffer"}</span>;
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

function RemoveButton({ sponsor }: { sponsor: SponsorView }) {
  const [state, action, pending] = useActionState(removeSponsorAction, initialFinanceActionState);
  const [confirming, setConfirming] = useState(false);
  if (!confirming) return <button type="button" onClick={() => setConfirming(true)} aria-label={`${sponsor.name} löschen`} className="grid size-10 place-items-center rounded-xl border border-slate-700 text-slate-400 hover:border-rose-500/50 hover:text-rose-300"><Trash2 size={15} /></button>;
  return (
    <form action={action} className="absolute inset-x-3 top-3 z-10 space-y-2 rounded-2xl border border-rose-500/40 bg-slate-950 p-3 shadow-xl">
      <input type="hidden" name="sponsorId" value={sponsor.id} />
      <p className="text-sm font-bold text-white">{sponsor.name} wirklich löschen?</p>
      <div className="flex gap-2">
        <button disabled={pending} className="min-h-10 flex-1 rounded-xl bg-rose-600 px-3 text-sm font-bold text-white hover:bg-rose-500">Löschen</button>
        <button type="button" onClick={() => setConfirming(false)} className="min-h-10 flex-1 rounded-xl border border-slate-700 px-3 text-sm text-slate-300">Abbrechen</button>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

function AssignTeam({ sponsor, seasonId, teams, takenBy }: { sponsor: SponsorView; seasonId: number; teams: Team[]; takenBy: Team | undefined }) {
  const [state, action, pending] = useActionState(assignSponsorAction, initialFinanceActionState);
  const [open, setOpen] = useState(false);
  const close = useMemo(() => () => setOpen(false), []);
  useCloseOnSuccess(state, close);
  if (!open) {
    return takenBy
      ? <button type="button" onClick={() => setOpen(true)} className="text-xs font-bold text-slate-400 underline-offset-2 hover:text-white hover:underline">Team ändern</button>
      : <button type="button" onClick={() => setOpen(true)} disabled={teams.length === 0} className="wizard-primary-button min-h-10 w-full px-4 text-sm"><Plus size={15} />Team zuweisen</button>;
  }
  return (
    <form action={action} className="w-full space-y-2">
      <input type="hidden" name="sponsorId" value={sponsor.id} />
      <input type="hidden" name="seasonId" value={seasonId} />
      <div className="flex gap-2">
        <select name="organizationId" defaultValue={takenBy?.id ?? teams[0]?.id} autoFocus className="form-control min-h-10 min-w-0 flex-1">
          {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
        </select>
        <button disabled={pending} className="wizard-primary-button min-h-10 px-4 text-sm">OK</button>
        <button type="button" onClick={() => setOpen(false)} aria-label="Abbrechen" className="grid size-10 shrink-0 place-items-center rounded-xl border border-slate-700 text-slate-400"><X size={15} /></button>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

function ReleaseTeam({ sponsor, seasonId }: { sponsor: SponsorView; seasonId: number }) {
  const [state, action, pending] = useActionState(assignSponsorAction, initialFinanceActionState);
  return (
    <form action={action} className="contents">
      <input type="hidden" name="sponsorId" value={sponsor.id} />
      <input type="hidden" name="seasonId" value={seasonId} />
      <input type="hidden" name="organizationId" value="" />
      <button disabled={pending} title="Sponsor wieder freigeben" className="inline-flex items-center gap-1 text-xs font-bold text-slate-400 hover:text-rose-300"><Unlink size={13} />lösen</button>
      {state.status === "error" ? <span className="text-xs text-rose-300">{state.message}</span> : null}
    </form>
  );
}

function SponsorCard({ sponsor, team, teams, seasonId, leagueCodes, canEdit, onEdit }: { sponsor: SponsorView; team?: Team; teams: Team[]; seasonId: number; leagueCodes: Map<number, string>; canEdit: boolean; onEdit: () => void }) {
  const main = sponsor.tier === "MAIN";
  const accent = team?.color ?? (main ? "#f59e0b" : "#64748b");
  return (
    <article className={`relative flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-[var(--color-card)] ${main ? "border-amber-500/30" : "border-slate-800"}`}>
      <div className="h-1.5" style={{ backgroundColor: accent }} />
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="min-w-0 truncate text-2xl font-black uppercase tracking-tight text-white">{sponsor.name}</h3>
          {canEdit ? <div className="flex shrink-0 gap-2"><button type="button" onClick={onEdit} aria-label={`${sponsor.name} bearbeiten`} className="grid size-10 place-items-center rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800"><Pencil size={15} /></button><RemoveButton sponsor={sponsor} /></div> : null}
        </div>

        <ul className="mt-3 space-y-2">
          {sponsor.goals.map((goal) => (
            <li key={goal.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-950/50 px-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate font-black text-white">{describeSponsorCondition({ id: goal.id, kind: goal.kind, amountEuro: BigInt(goal.amountEuro), maxPosition: goal.maxPosition, leagueId: goal.leagueId }, leagueCodes)}</p>
                <p className="mt-0.5 text-xs"><GoalStatus goal={goal} assigned={Boolean(team)} /></p>
              </div>
              <p className="shrink-0 text-lg font-black tabular-nums text-emerald-300">{money(goal.amountEuro)}</p>
            </li>
          ))}
        </ul>
        {sponsor.notes ? <p className="mt-2 text-xs text-slate-500">{sponsor.notes}</p> : null}

        <div className="mt-auto space-y-2 border-t border-slate-800 pt-3">
          {team ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="flex min-w-0 items-center gap-2 font-bold text-white"><span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: team.color }} /><span className="truncate">{team.name}</span></span>
              <span className="text-xs tabular-nums text-slate-400">ausgezahlt {money(sponsor.paidEuro)}</span>
            </div>
          ) : <p className="text-sm font-bold text-sky-300">Noch frei – kein Team</p>}
          {canEdit ? (
            <div className="flex flex-wrap items-center gap-3">
              <AssignTeam sponsor={sponsor} seasonId={seasonId} teams={teams} takenBy={team} />
              {team ? <ReleaseTeam sponsor={sponsor} seasonId={seasonId} /> : null}
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ Board */

function TierSection({ title, icon, sponsors, empty, children }: { title: string; icon: ReactNode; sponsors: SponsorView[]; empty: string; children: ReactNode }) {
  return (
    <section className="min-w-0 space-y-3">
      <h3 className="flex items-center gap-2 text-base font-black uppercase tracking-wider text-white">{icon}{title}<span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-300">{sponsors.length}</span></h3>
      {sponsors.length > 0 ? <div className="grid min-w-0 gap-4 md:grid-cols-2 2xl:grid-cols-3">{children}</div> : <p className="rounded-2xl border border-dashed border-slate-700 p-5 text-sm text-slate-400">{empty}</p>}
    </section>
  );
}

export function SponsorBoard({ seasonId, seasonName, sponsors, teams, leagues, summary, canEdit }: {
  seasonId: number;
  seasonName: string;
  sponsors: SponsorView[];
  teams: Team[];
  leagues: League[];
  summary: { main: number; secondary: number; assigned: number; paidEuro: string; dueEuro: string };
  canEdit: boolean;
}) {
  const [dialog, setDialog] = useState<{ sponsor?: SponsorView; tier: "MAIN" | "SECONDARY" } | null>(null);
  const leagueCodes = useMemo(() => new Map(leagues.map((league) => [league.id, league.code])), [leagues]);
  const teamById = useMemo(() => new Map(teams.map((team) => [team.id, team])), [teams]);
  const closeDialog = useMemo(() => () => setDialog(null), []);
  const order = (left: SponsorView, right: SponsorView) => Number(left.organizationId !== null) - Number(right.organizationId !== null) || left.name.localeCompare(right.name, "de");
  const main = sponsors.filter((sponsor) => sponsor.tier === "MAIN").sort(order);
  const secondary = sponsors.filter((sponsor) => sponsor.tier === "SECONDARY").sort(order);
  const card = (sponsor: SponsorView) => (
    <SponsorCard key={sponsor.id} sponsor={sponsor} team={sponsor.organizationId ? teamById.get(sponsor.organizationId) : undefined} teams={teams} seasonId={seasonId} leagueCodes={leagueCodes} canEdit={canEdit} onEdit={() => setDialog({ sponsor, tier: sponsor.tier })} />
  );

  return (
    <section className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-black uppercase tracking-wide text-white">Sponsoren · {seasonName}</h2>
        {canEdit ? <button type="button" onClick={() => setDialog({ tier: "MAIN" })} className="wizard-primary-button min-h-11 px-5"><Plus size={18} />Sponsor hinzufügen</button> : null}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Hauptsponsoren", value: String(summary.main), tone: "text-amber-300" },
          { label: "Nebensponsoren", value: String(summary.secondary), tone: "text-white" },
          { label: "Vergeben", value: `${summary.assigned} / ${summary.main + summary.secondary}`, tone: "text-sky-300" },
          { label: "Ausgezahlt", value: money(summary.paidEuro), tone: "text-emerald-300" },
        ].map((tile) => (
          <div key={tile.label} className="rounded-2xl border border-slate-800 bg-[var(--color-card)] p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{tile.label}</p>
            <p className={`mt-2 text-2xl font-black tabular-nums ${tile.tone}`}>{tile.value}</p>
          </div>
        ))}
      </div>

      <TierSection title="Hauptsponsoren" icon={<Crown size={18} className="text-amber-300" />} sponsors={main} empty={canEdit ? "Noch keine Hauptsponsoren – oben mit „Sponsor hinzufügen“ anlegen." : "Noch keine Hauptsponsoren."}>
        {main.map(card)}
      </TierSection>

      <TierSection title="Nebensponsoren" icon={<Star size={18} className="text-slate-300" />} sponsors={secondary} empty={canEdit ? "Noch keine Nebensponsoren – oben mit „Sponsor hinzufügen“ anlegen." : "Noch keine Nebensponsoren."}>
        {secondary.map(card)}
      </TierSection>

      {dialog ? <SponsorDialog leagues={leagues} sponsor={dialog.sponsor} defaultTier={dialog.tier} onClose={closeDialog} /> : null}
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
