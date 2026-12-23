"use client";

import { useMemo, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { BadgeEuro, Check, CircleAlert, Loader2, Minus, Plus, Settings2, Sheet, Trash2, UserRoundX, X } from "lucide-react";
import { EINTEILUNG_LEAGUES, type EinteilungLeague, type EinteilungSettings } from "@/lib/transfers/einteilung";
import {
  applyEinteilungDiscordAction,
  applyEinteilungMarketValuesAction,
  previewEinteilungAction,
  removeTeamRolesAction,
  saveEinteilungSettingsAction,
  teamRoleOverviewAction,
} from "@/lib/transfers/einteilung-actions";
import type { EinteilungPreview, EinteilungPreviewRow, TeamRoleOverview } from "@/lib/transfers/einteilung-server";

type Role = { id: string; name: string; color: string | null };

type Props = {
  initialSettings: EinteilungSettings;
  settingsStored: boolean;
  roles: Role[];
  leagueColors: Partial<Record<string, string>>;
  canManageDiscord: boolean;
};

const BATCH = 10;

function lapTime(ms: number | null): string {
  if (!ms) return "–";
  const minutes = Math.floor(ms / 60000);
  const seconds = (ms % 60000) / 1000;
  return `${minutes}:${seconds.toFixed(3).padStart(6, "0")}`;
}

function mio(euro: number | null): string {
  if (euro === null) return "–";
  return `${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 }).format(euro / 1_000_000)} Mio.`;
}

function hasDiscordChange(row: EinteilungPreviewRow): boolean {
  return row.addRoles.length > 0 || row.removeRoles.length > 0 || row.nickname !== null;
}

function hasValueChange(row: EinteilungPreviewRow): boolean {
  return Boolean(row.driverId && row.marketValueEuro && row.marketValueEuro > 0 && row.marketValueEuro !== row.currentValueEuro);
}

function LeagueChip({ league, color }: { league: string | null; color?: string }) {
  if (!league) return <span className="inline-flex h-6 items-center rounded-md border border-slate-700 px-2 text-xs font-bold text-slate-500">ohne</span>;
  return (
    <span className="inline-flex h-6 items-center rounded-md px-2 text-xs font-black text-slate-950" style={{ background: color ?? "#94a3b8" }}>
      {league}
    </span>
  );
}

function RoleChip({ role, kind }: { role: Role | undefined; kind: "add" | "remove" | "plain" }) {
  const style = { "--role": role?.color ?? "#94a3b8" } as CSSProperties;
  const tone = kind === "add" ? "bg-emerald-500/10 text-emerald-200" : kind === "remove" ? "bg-rose-500/10 text-rose-200 line-through decoration-rose-300/60" : "bg-slate-800 text-slate-200";
  return (
    <span style={style} className={`inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-[0.7rem] font-bold ${tone}`}>
      {kind === "add" ? <Plus size={11} aria-hidden="true" /> : kind === "remove" ? <Minus size={11} aria-hidden="true" /> : null}
      <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--role)]" aria-hidden="true" />
      <span className="truncate">{role?.name ?? "unbekannte Rolle"}</span>
    </span>
  );
}

/** Discord separator roles like "———LIGA———" are not real roles. */
function isSeparator(role: Role): boolean {
  return /^[\s—–\-_=]{3,}|[—–]{3,}/.test(role.name);
}

/** Roles of one league: chips to remove, a search list to add as many as needed. */
function RolePicker({ label, value, onChange, roles, color }: { label: ReactNode; value: string[]; onChange: (next: string[]) => void; roles: Role[]; color?: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const byId = new Map(roles.map((role) => [role.id, role]));
  const search = query.trim().toLowerCase();
  const list = roles.filter((role) => !isSeparator(role) && (!search || role.name.toLowerCase().includes(search)));
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((entry) => entry !== id) : [...value, id]);
  return (
    <div className="grid min-w-0 gap-2 rounded-xl border border-slate-800 p-2.5 sm:grid-cols-[5.5rem_minmax(0,1fr)] sm:items-start" style={color ? { borderLeft: `4px solid ${color}` } : undefined}>
      <div className="pt-2 text-sm font-black text-white">{label}</div>
      <div className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {value.map((id) => (
            <span key={id} className="inline-flex min-h-11 max-w-full items-center gap-1 rounded-lg bg-slate-800 pl-2.5 text-sm font-bold text-slate-100">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: byId.get(id)?.color ?? "#94a3b8" }} aria-hidden="true" />
              <span className="truncate">{byId.get(id)?.name ?? id}</span>
              <button type="button" onClick={() => toggle(id)} className="inline-flex h-11 w-11 shrink-0 items-center justify-center text-slate-400 hover:text-white" aria-label={`${byId.get(id)?.name ?? "Rolle"} entfernen`}>
                <X size={16} />
              </button>
            </span>
          ))}
          <button type="button" onClick={() => setOpen((current) => !current)} aria-expanded={open} className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 text-sm font-bold ${open ? "border-blue-500/60 bg-blue-500/15 text-white" : "border-dashed border-slate-600 text-slate-300 hover:text-white"}`}>
            {open ? <Check size={16} /> : <Plus size={16} />}{open ? "Fertig" : value.length ? "Weitere Rolle" : "Rolle hinzufügen"}
          </button>
        </div>
        {open ? (
          <div className="mt-2 rounded-xl border border-slate-700 bg-slate-950/60 p-2">
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Rolle suchen, z. B. F2"
              className="form-control min-h-11 w-full"
              aria-label="Rolle suchen"
              autoFocus
            />
            <p className="mt-1.5 px-1 text-xs text-slate-400">Antippen zum Hinzufügen oder Entfernen – du kannst beliebig viele wählen.</p>
            <ul className="mt-1.5 grid max-h-72 gap-1 overflow-y-auto sm:grid-cols-2">
              {list.map((role) => {
                const active = value.includes(role.id);
                return (
                  <li key={role.id}>
                    <button type="button" onClick={() => toggle(role.id)} aria-pressed={active} className={`flex min-h-11 w-full min-w-0 items-center gap-2 rounded-lg px-2.5 text-left text-sm ${active ? "bg-blue-500/15 font-bold text-white" : "text-slate-200 hover:bg-slate-800"}`}>
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: role.color ?? "#94a3b8" }} aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{role.name}</span>
                      {active ? <Check size={16} className="shrink-0 text-blue-300" /> : null}
                    </button>
                  </li>
                );
              })}
              {list.length === 0 ? <li className="px-2.5 py-3 text-sm text-slate-400">Keine Rolle gefunden.</li> : null}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function SettingsPanel({ initial, stored, roles, leagueColors, canEdit }: { initial: EinteilungSettings; stored: boolean; roles: Role[]; leagueColors: Props["leagueColors"]; canEdit: boolean }) {
  const [settings, setSettings] = useState(initial);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(stored ? null : { ok: true, text: "Vorschlag aus den verknüpften Liga-Rollen – bitte prüfen und speichern." });
  const [pending, startTransition] = useTransition();
  const roleColor = new Map(roles.map((role) => [role.id, role.color]));
  // League without its own colour in the app: take the colour of its Discord role.
  const leagueRoleColor = (league: EinteilungLeague): string | undefined => settings.leagueRoles[league].map((id) => roleColor.get(id)).find((color): color is string => Boolean(color));
  const setLeague = (league: EinteilungLeague, next: string[]) => setSettings((current) => ({ ...current, leagueRoles: { ...current.leagueRoles, [league]: next } }));

  return (
    <details className="master-card min-w-0 [&_summary::-webkit-details-marker]:hidden" open={!stored}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3">
        <Settings2 className="shrink-0 text-slate-400" />
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-white">Rollen-Regeln</h2>
          <p className="text-sm text-slate-400">Wer in welche Liga eingeteilt wird, bekommt diese Discord-Rollen.</p>
        </div>
      </summary>
      {roles.length === 0 ? <p className="mt-4 text-sm text-amber-300">Die Discord-Rollen konnten nicht geladen werden.</p> : null}
      <div className="mt-4 grid min-w-0 gap-2">
        {EINTEILUNG_LEAGUES.map((league) => (
          <RolePicker key={league} label={league} color={leagueColors[league] ?? leagueRoleColor(league)} value={settings.leagueRoles[league]} onChange={(next) => setLeague(league, next)} roles={roles} />
        ))}
        <RolePicker label={<span>Alle <span className="block text-xs font-normal text-slate-400">jede Liga</span></span>} value={settings.everyoneRoles} onChange={(next) => setSettings((current) => ({ ...current, everyoneRoles: next }))} roles={roles} />
      </div>
      <div className="mt-3 grid gap-1 sm:grid-cols-2">
        <label className="flex min-h-11 items-center gap-3 text-sm text-slate-200">
          <input type="checkbox" className="h-5 w-5" checked={settings.removeOtherLeagueRoles} onChange={(event) => setSettings((current) => ({ ...current, removeOtherLeagueRoles: event.target.checked }))} />
          Rollen der anderen Ligen wegnehmen
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm text-slate-200">
          <input type="checkbox" className="h-5 w-5" checked={settings.updateNicknames} onChange={(event) => setSettings((current) => ({ ...current, updateNicknames: event.target.checked }))} />
          [Fx] im Discord-Namen anpassen
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!canEdit || pending}
          onClick={() => startTransition(async () => {
            const result = await saveEinteilungSettingsAction(settings);
            setMessage(result.ok ? { ok: true, text: "Regeln gespeichert. Vorschau neu laden, damit sie gelten." } : { ok: false, text: result.error });
          })}
          className="wizard-primary-button inline-flex min-h-11 items-center gap-2 px-5 disabled:opacity-50"
        >
          {pending ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}Regeln speichern
        </button>
        {message ? <p className={`text-sm ${message.ok ? "text-slate-300" : "text-rose-300"}`}>{message.text}</p> : null}
        {!canEdit ? <p className="text-sm text-slate-400">Nur Administratoren können die Regeln ändern.</p> : null}
      </div>
    </details>
  );
}

/** Takes every team role away from everyone (e.g. before a new season). */
function TeamRoleCleanup({ canEdit }: { canEdit: boolean }) {
  const [overview, setOverview] = useState<TeamRoleOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failures, setFailures] = useState<Array<{ name: string; message: string }>>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();

  function check() {
    setError(null);
    setNotice(null);
    startLoading(async () => {
      const result = await teamRoleOverviewAction();
      if (result.ok) setOverview(result.data);
      else setError(result.error);
    });
  }

  async function removeAll() {
    if (!overview) return;
    setConfirming(false);
    setFailures([]);
    setNotice(null);
    const names = new Map<string, string>(overview.members.map((member) => [member.discordId, member.name]));
    const ids = overview.members.map((member) => member.discordId);
    const failed: Array<{ name: string; message: string }> = [];
    setProgress({ done: 0, total: ids.length });
    for (let index = 0; index < ids.length; index += BATCH) {
      const result = await removeTeamRolesAction(ids.slice(index, index + BATCH));
      if (!result.ok) {
        setError(result.error);
        break;
      }
      for (const entry of result.data) if (!entry.ok) failed.push({ name: names.get(entry.discordId) ?? String(entry.discordId), message: entry.message ?? "Fehler" });
      setProgress({ done: Math.min(ids.length, index + BATCH), total: ids.length });
    }
    setProgress(null);
    setFailures(failed);
    setNotice(failed.length ? `Fertig – bei ${failed.length} Mitgliedern hat es nicht geklappt.` : "Fertig – alle Team-Rollen sind entfernt.");
    const refreshed = await teamRoleOverviewAction();
    if (refreshed.ok) setOverview(refreshed.data);
  }

  return (
    <section className="master-card min-w-0">
      <div className="flex items-start gap-3">
        <Trash2 className="mt-1 shrink-0 text-rose-300" />
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-white">Team-Rollen entfernen</h2>
          <p className="mt-1 text-sm text-slate-400">Nimmt allen Mitgliedern die Team-Rollen (McLaren, Ferrari, …) weg, z. B. vor einer neuen Saison. Alle anderen Rollen bleiben.</p>
        </div>
      </div>
      {overview ? (
        <>
          <p className="mt-4 text-sm text-slate-200"><span className="text-2xl font-black tabular-nums text-white">{overview.members.length}</span> Mitglieder haben noch eine Team-Rolle.</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {overview.teams.map((team) => (
              <span key={team.roleId} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 px-2 py-1 text-xs text-slate-300">
                <span className="min-w-0 truncate">{team.name}</span><span className="font-bold tabular-nums text-white">{team.members}</span>
              </span>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-400">Achtung: Team-Rollen bestimmen auch das Team in der App – danach nimmt der Discord-Abgleich die Fahrer aus ihren Teams.</p>
        </>
      ) : null}
      {error ? <p className="mt-3 flex items-start gap-2 text-sm text-rose-300"><CircleAlert size={16} className="mt-0.5 shrink-0" />{error}</p> : null}
      {notice ? <p className="mt-3 text-sm text-emerald-300">{notice}</p> : null}
      {failures.length ? (
        <ul className="mt-2 grid gap-1 text-xs text-rose-300">{failures.map((failure) => <li key={failure.name} className="min-w-0 truncate">{failure.name}: {failure.message}</li>)}</ul>
      ) : null}
      <div className="mt-4">
        {progress ? (
          <div className="flex min-h-11 items-center gap-3 text-sm text-slate-200">
            <Loader2 size={16} className="shrink-0 animate-spin" />
            <span className="tabular-nums">{progress.done} / {progress.total}</span>
            <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-800"><span className="block h-full bg-rose-400 transition-[width]" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} /></span>
          </div>
        ) : confirming && overview ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <p className="min-w-0 flex-1 text-sm text-slate-200">Wirklich bei {overview.members.length} Mitgliedern alle Team-Rollen entfernen?</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setConfirming(false)} className="wizard-secondary-button min-h-11 px-4">Abbrechen</button>
              <button type="button" onClick={removeAll} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-rose-600 px-4 text-sm font-bold text-white hover:bg-rose-500">Ja, entfernen</button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
            <button type="button" disabled={!canEdit || loading} onClick={check} className="wizard-secondary-button inline-flex min-h-11 items-center justify-center gap-2 px-5 disabled:opacity-50">
              {loading ? <Loader2 size={16} className="animate-spin" /> : null}{overview ? "Neu prüfen" : "Prüfen"}
            </button>
            {overview ? (
              <button type="button" disabled={!canEdit || overview.members.length === 0} onClick={() => setConfirming(true)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-rose-500/50 bg-rose-500/10 px-5 text-sm font-bold text-rose-200 hover:bg-rose-500/20 disabled:opacity-50">
                <Trash2 size={16} />Bei allen entfernen ({overview.members.length})
              </button>
            ) : null}
          </div>
        )}
        {!canEdit ? <p className="mt-2 text-sm text-slate-400">Nur Administratoren können Rollen entfernen.</p> : null}
      </div>
    </section>
  );
}

type Filter = "changes" | "all" | "missing" | EinteilungLeague;

export default function EinteilungImport({ initialSettings, settingsStored, roles: initialRoles, leagueColors, canManageDiscord }: Props) {
  const [link, setLink] = useState("");
  const [preview, setPreview] = useState<EinteilungPreview | null>(null);
  const [usedLink, setUsedLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("changes");
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [results, setResults] = useState<Map<string, { ok: boolean; message: string | null }>>(new Map());
  const [notice, setNotice] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [loading, startLoading] = useTransition();
  const [savingValues, startSavingValues] = useTransition();

  const roles = preview?.roles.length ? preview.roles : initialRoles;
  const roleById = useMemo(() => new Map(roles.map((role) => [role.id, role])), [roles]);
  const colors = useMemo(() => {
    const map: Partial<Record<string, string>> = { ...leagueColors };
    for (const entry of preview?.legend ?? []) map[entry.league] = entry.color;
    return map;
  }, [leagueColors, preview]);

  const rows = preview?.rows ?? [];
  const counts = useMemo(() => {
    const perLeague = new Map<string, number>();
    for (const row of rows) if (row.league) perLeague.set(row.league, (perLeague.get(row.league) ?? 0) + 1);
    return {
      perLeague,
      missing: rows.filter((row) => !row.discordId).length,
      discord: rows.filter(hasDiscordChange).length,
      values: rows.filter(hasValueChange).length,
      noDriver: rows.filter((row) => !row.driverId).length,
    };
  }, [rows]);

  const visible = rows.filter((row) => {
    if (filter === "all") return true;
    if (filter === "changes") return hasDiscordChange(row) || hasValueChange(row) || row.warning !== null;
    if (filter === "missing") return !row.discordId || !row.driverId;
    return row.league === filter;
  });

  const selected = (row: EinteilungPreviewRow) => !skipped.has(row.key);
  const discordKeys = rows.filter((row) => selected(row) && row.discordId && hasDiscordChange(row) && !results.get(row.key)?.ok).map((row) => row.key);
  const valueKeys = rows.filter((row) => selected(row) && hasValueChange(row)).map((row) => row.key);

  function load() {
    setError(null);
    setNotice(null);
    setResults(new Map());
    setSkipped(new Set());
    setConfirming(false);
    startLoading(async () => {
      const result = await previewEinteilungAction(link);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setPreview(result.data);
      setUsedLink(link);
    });
  }

  function toggle(key: string) {
    setSkipped((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function saveValues() {
    setNotice(null);
    startSavingValues(async () => {
      const result = await applyEinteilungMarketValuesAction(usedLink, valueKeys);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setNotice(`${result.data.changed} Marktwerte gespeichert.`);
      const refreshed = await previewEinteilungAction(usedLink);
      if (refreshed.ok) setPreview(refreshed.data);
    });
  }

  async function applyDiscord() {
    setConfirming(false);
    setNotice(null);
    setError(null);
    const keys = [...discordKeys];
    setProgress({ done: 0, total: keys.length });
    let failed = 0;
    for (let index = 0; index < keys.length; index += BATCH) {
      const result = await applyEinteilungDiscordAction(usedLink, keys.slice(index, index + BATCH));
      if (!result.ok) {
        setError(result.error);
        break;
      }
      failed += result.data.filter((entry) => !entry.ok).length;
      setResults((current) => {
        const next = new Map(current);
        for (const entry of result.data) next.set(entry.key, { ok: entry.ok, message: entry.message });
        return next;
      });
      setProgress({ done: Math.min(keys.length, index + BATCH), total: keys.length });
    }
    setProgress(null);
    setNotice(failed ? `Discord fertig – ${failed} Mitglieder konnten nicht geändert werden (rot markiert).` : "Discord fertig – Rollen und Namen sind gesetzt.");
  }

  const filters: Array<{ key: Filter; label: string; count?: number }> = [
    { key: "changes", label: "Änderungen" },
    { key: "all", label: "Alle", count: rows.length },
    { key: "missing", label: "Nicht gefunden", count: rows.filter((row) => !row.discordId || !row.driverId).length },
    ...EINTEILUNG_LEAGUES.filter((league) => counts.perLeague.has(league)).map((league) => ({ key: league as Filter, label: league, count: counts.perLeague.get(league) })),
  ];

  return (
    <div className="grid min-w-0 gap-5">
      <section className="master-card min-w-0">
        <div className="flex items-start gap-3">
          <Sheet className="mt-1 shrink-0 text-emerald-300" />
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-white">Einteilung aus Google Sheet</h2>
            <p className="mt-1 text-sm text-slate-400">Link zum Tab „Rangliste“ einfügen. Die Zellfarbe ergibt die Liga, Spalte C den Marktwert in Mio. €. Erst kommt die Vorschau, geändert wird erst nach deiner Bestätigung.</p>
          </div>
        </div>
        <form className="mt-4 flex min-w-0 flex-col gap-2 sm:flex-row" onSubmit={(event) => { event.preventDefault(); load(); }}>
          <input
            type="url"
            inputMode="url"
            required
            value={link}
            onChange={(event) => setLink(event.target.value)}
            placeholder="https://docs.google.com/spreadsheets/d/…/edit?gid=…"
            className="form-control min-h-11 w-full min-w-0 flex-1"
            aria-label="Google-Sheet-Link"
          />
          <button disabled={loading || !link.trim()} className="wizard-primary-button inline-flex min-h-11 shrink-0 items-center justify-center gap-2 px-5 disabled:opacity-50">
            {loading ? <Loader2 size={16} className="animate-spin" /> : null}Vorschau laden
          </button>
        </form>
        {error ? <p className="mt-3 flex items-start gap-2 text-sm text-rose-300"><CircleAlert size={16} className="mt-0.5 shrink-0" />{error}</p> : null}
      </section>

      <SettingsPanel initial={initialSettings} stored={settingsStored} roles={initialRoles} leagueColors={leagueColors} canEdit={canManageDiscord} />

      <TeamRoleCleanup canEdit={canManageDiscord} />

      {preview ? (
        <section className="master-card min-w-0">
          {preview.discordError ? <p className="mb-3 flex items-start gap-2 rounded-xl bg-amber-500/10 p-3 text-sm text-amber-200"><CircleAlert size={16} className="mt-0.5 shrink-0" />{preview.discordError}</p> : null}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl bg-slate-900/60 p-3"><p className="text-2xl font-black text-white tabular-nums">{rows.length}</p><p className="text-xs text-slate-400">Fahrer in der Tabelle</p></div>
            <div className="rounded-xl bg-slate-900/60 p-3"><p className="text-2xl font-black text-emerald-300 tabular-nums">{counts.discord}</p><p className="text-xs text-slate-400">Discord-Änderungen</p></div>
            <div className="rounded-xl bg-slate-900/60 p-3"><p className="text-2xl font-black text-amber-300 tabular-nums">{counts.values}</p><p className="text-xs text-slate-400">neue Marktwerte</p></div>
            <div className="rounded-xl bg-slate-900/60 p-3"><p className="text-2xl font-black text-rose-300 tabular-nums">{counts.missing}</p><p className="text-xs text-slate-400">nicht auf Discord gefunden</p></div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Fahrer je Liga">
            {preview.legend.map((entry) => (
              <span key={entry.league} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 px-2 py-1 text-xs text-slate-300">
                <LeagueChip league={entry.league} color={entry.color} />
                <span className="tabular-nums">{counts.perLeague.get(entry.league) ?? 0}{entry.count !== null && entry.count !== (counts.perLeague.get(entry.league) ?? 0) ? ` (Legende ${entry.count})` : ""}</span>
              </span>
            ))}
          </div>

          <p className="mt-3 text-xs text-slate-400">Hinweis: Die Liga-Rolle bestimmt auch die Liga in der App – nach dem Anwenden ordnet der Discord-Abgleich die Fahrer automatisch ihrer neuen Liga zu.</p>

          <nav className="scroll-strip mt-4 flex gap-2 overflow-x-auto" aria-label="Filter">
            {filters.map((entry) => (
              <button key={entry.key} type="button" onClick={() => setFilter(entry.key)} aria-pressed={filter === entry.key} className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-sm font-bold ${filter === entry.key ? "border-blue-500/60 bg-blue-500/15 text-white" : "border-slate-800 text-slate-400"}`}>
                {entry.label}{entry.count !== undefined ? <span className="tabular-nums text-slate-400">{entry.count}</span> : null}
              </button>
            ))}
          </nav>

          <div className="mt-3 hidden grid-cols-[2.75rem_minmax(0,1.3fr)_3.5rem_minmax(0,1fr)_minmax(0,1.7fr)] gap-3 px-2 text-xs font-bold text-slate-500 lg:grid">
            <span /><span>Fahrer</span><span>Liga</span><span>Marktwert</span><span>Discord</span>
          </div>
          <ul className="mt-1 divide-y divide-slate-800 rounded-2xl border border-slate-800">
            {visible.map((row) => {
              const result = results.get(row.key);
              const active = selected(row);
              const actionable = hasDiscordChange(row) || hasValueChange(row);
              return (
                <li key={row.key} className={`grid min-w-0 grid-cols-[2.75rem_minmax(0,1fr)] gap-x-2 gap-y-1.5 px-2 py-2.5 lg:grid-cols-[2.75rem_minmax(0,1.3fr)_3.5rem_minmax(0,1fr)_minmax(0,1.7fr)] lg:items-center lg:gap-3 ${active ? "" : "opacity-50"}`}>
                  <label className="row-span-3 flex h-11 w-11 items-center justify-center lg:row-span-1">
                    <input type="checkbox" className="h-5 w-5" disabled={!actionable} checked={active && actionable} onChange={() => toggle(row.key)} aria-label={`${row.name} übernehmen`} />
                  </label>
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="lg:hidden"><LeagueChip league={row.league} color={row.league ? colors[row.league] : undefined} /></span>
                      <p className="min-w-0 truncate font-bold text-white">{row.name}</p>
                    </div>
                    <p className="truncate text-xs text-slate-400">
                      {lapTime(row.averageMs)} · {row.discordName ? `Discord: ${row.discordName}` : <span className="text-rose-300">nicht auf Discord gefunden</span>}
                      {row.driverName ? null : <span className="text-amber-300"> · kein App-Fahrer</span>}
                    </p>
                  </div>
                  <div className="hidden lg:block"><LeagueChip league={row.league} color={row.league ? colors[row.league] : undefined} /></div>
                  <div className="col-start-2 flex min-w-0 items-center gap-1.5 text-sm lg:col-start-auto">
                    <BadgeEuro size={14} className="shrink-0 text-slate-500 lg:hidden" aria-hidden="true" />
                    {hasValueChange(row) ? (
                      <span className="tabular-nums"><span className="text-slate-500">{mio(row.currentValueEuro)}</span> → <span className="font-bold text-amber-300">{mio(row.marketValueEuro)}</span></span>
                    ) : (
                      <span className="tabular-nums text-slate-400">{mio(row.marketValueEuro)}</span>
                    )}
                  </div>
                  <div className="col-start-2 flex min-w-0 flex-wrap items-center gap-1 lg:col-start-auto">
                    {row.addRoles.map((id) => <RoleChip key={`a${id}`} role={roleById.get(id)} kind="add" />)}
                    {row.removeRoles.map((id) => <RoleChip key={`r${id}`} role={roleById.get(id)} kind="remove" />)}
                    {row.nickname ? <span className="min-w-0 max-w-full truncate rounded-md bg-sky-500/10 px-1.5 py-0.5 text-[0.7rem] font-bold text-sky-200">Name → {row.nickname.to}</span> : null}
                    {row.discordId && !hasDiscordChange(row) ? <span className="text-xs text-slate-500">Discord passt</span> : null}
                    {row.warning ? <span className="text-xs text-amber-300">{row.warning}</span> : null}
                    {result ? <span className={`inline-flex items-center gap-1 text-xs font-bold ${result.ok ? "text-emerald-300" : "text-rose-300"}`}>{result.ok ? <Check size={12} /> : <UserRoundX size={12} />}{result.message ?? (result.ok ? "erledigt" : "Fehler")}</span> : null}
                  </div>
                </li>
              );
            })}
            {visible.length === 0 ? <li className="px-3 py-4 text-sm text-slate-400">Keine Fahrer in dieser Ansicht.</li> : null}
          </ul>

          <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 mt-4 rounded-2xl border border-slate-700 bg-[var(--color-card)]/95 p-2.5 shadow-2xl backdrop-blur lg:bottom-[4.5rem] lg:p-3">
            {notice ? <p className="mb-2 text-sm text-emerald-300">{notice}</p> : null}
            {progress ? (
              <div className="flex min-h-11 items-center gap-3 text-sm text-slate-200">
                <Loader2 size={16} className="shrink-0 animate-spin" />
                <span className="tabular-nums">Discord: {progress.done} / {progress.total}</span>
                <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-800"><span className="block h-full bg-emerald-400 transition-[width]" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} /></span>
              </div>
            ) : confirming ? (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <p className="min-w-0 flex-1 text-sm text-slate-200">{discordKeys.length} Discord-Mitglieder jetzt ändern (Rollen und Namen wie in der Vorschau)?</p>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setConfirming(false)} className="wizard-secondary-button min-h-11 px-4">Abbrechen</button>
                  <button type="button" onClick={applyDiscord} className="wizard-primary-button min-h-11 px-4">Ja, anwenden</button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button type="button" disabled={savingValues || valueKeys.length === 0} onClick={saveValues} className="wizard-secondary-button inline-flex min-h-11 items-center justify-center gap-2 px-4 disabled:opacity-50">
                  {savingValues ? <Loader2 size={16} className="animate-spin" /> : <BadgeEuro size={16} />}Marktwerte übernehmen ({valueKeys.length})
                </button>
                <button type="button" disabled={!canManageDiscord || discordKeys.length === 0 || !preview.discordAvailable} onClick={() => setConfirming(true)} className="wizard-primary-button inline-flex min-h-11 items-center justify-center gap-2 px-4 disabled:opacity-50">
                  Discord anwenden ({discordKeys.length})
                </button>
              </div>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}
