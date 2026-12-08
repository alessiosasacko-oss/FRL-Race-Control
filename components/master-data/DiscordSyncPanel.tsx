"use client";

import { Plus, RefreshCw, Save, Wand2 } from "lucide-react";
import { useState } from "react";
import { useLiveActionState as useActionState } from "@/components/live/useLiveActionState";
import FormMessage from "@/components/ui/FormMessage";
import type { Role } from "@/domain/enums";
import {
  createDefaultTeamsAction,
  runDiscordSyncAction,
  saveDiscordRoleLinksAction,
  type DiscordSyncActionState,
} from "@/lib/discord/member-sync-actions";
import type { MemberSyncSummary } from "@/lib/discord/member-sync";
import { rosterChannelLeague } from "@/lib/discord/driver-roster-parse";
import { isCarChannelName } from "@/lib/discord/car-images-parse";
import { leagueShortLabel } from "@/lib/championship/league-colors";
import { matchAppRole, matchLeagueRole, matchTeamRole } from "@/lib/discord/role-matching";

const initialState: DiscordSyncActionState = { status: "idle", message: "" };

type RoleOption = { id: string; name: string };
type ChannelOption = { id: string; name: string };
type LeagueLink = { id: number; code: string; label: string; discordRoleId: string | null; numberChannelId: string | null };
type TeamLink = { id: number; label: string; shortName: string; discordRoleId: string | null };
type AppRoleLink = { role: string; label: string; discordRoleId: string | null };

function RoleSelect({ name, value, roles, label, onChange }: { name: string; value: string; roles: RoleOption[] | null; label: string; onChange: (value: string) => void }) {
  const known = !value || roles?.some((role) => role.id === value);
  return (
    <label className="master-label min-w-0">
      {label}
      {roles ? (
        <select name={name} value={value} onChange={(event) => onChange(event.target.value)} className={`form-control mt-1.5 min-h-11 ${value ? "" : "text-slate-500"}`}>
          <option value="">— keine Rolle —</option>
          {!known && value ? <option value={value}>Unbekannte Rolle ({value})</option> : null}
          {roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
        </select>
      ) : (
        <input name={name} value={value} onChange={(event) => onChange(event.target.value)} inputMode="numeric" placeholder="Rollen-ID" className="form-control mt-1.5 min-h-11" />
      )}
    </label>
  );
}

function ChannelSelect({ name, value, channels, label, onChange }: { name: string; value: string; channels: ChannelOption[] | null; label: string; onChange: (value: string) => void }) {
  const known = !value || channels?.some((channel) => channel.id === value);
  return (
    <label className="master-label min-w-0">
      {label}
      {channels ? (
        <select name={name} value={value} onChange={(event) => onChange(event.target.value)} className={`form-control mt-1.5 min-h-11 ${value ? "" : "text-slate-500"}`}>
          <option value="">— automatisch am Namen —</option>
          {!known && value ? <option value={value}>Unbekannter Kanal ({value})</option> : null}
          {channels.map((channel) => <option key={channel.id} value={channel.id}>#{channel.name}</option>)}
        </select>
      ) : (
        <input name={name} value={value} onChange={(event) => onChange(event.target.value)} inputMode="numeric" placeholder="Kanal-ID" className="form-control mt-1.5 min-h-11" />
      )}
    </label>
  );
}

export default function DiscordSyncPanel({
  leagues,
  teams,
  appRoles,
  roles,
  channels = null,
  carChannelId = null,
  lastRun,
}: {
  leagues: LeagueLink[];
  teams: TeamLink[];
  appRoles: AppRoleLink[];
  roles: RoleOption[] | null;
  /** Text channels for the driver-number list picker. */
  channels?: ChannelOption[] | null;
  /** Channel with one car picture per team. */
  carChannelId?: string | null;
  lastRun: { finishedAt: string | null; summary: MemberSyncSummary | null } | null;
}) {
  const [saveState, save, saving] = useActionState(saveDiscordRoleLinksAction, initialState);
  const [syncState, sync, syncing] = useActionState(runDiscordSyncAction, initialState);
  const [teamsState, createTeams, creatingTeams] = useActionState(createDefaultTeamsAction, initialState);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries([
    ...appRoles.map((link) => [`app-${link.role}`, link.discordRoleId ?? ""]),
    ...leagues.map((link) => [`league-${link.id}`, link.discordRoleId ?? ""]),
    ...leagues.map((link) => [`numbers-${link.id}`, link.numberChannelId ?? ""]),
    ...teams.map((link) => [`team-${link.id}`, link.discordRoleId ?? ""]),
    ["cars-channel", carChannelId ?? ""],
  ]));
  const [matchNote, setMatchNote] = useState("");
  const set = (name: string) => (value: string) => setValues((current) => ({ ...current, [name]: value }));

  function autoMatch() {
    let found = 0;
    const next = { ...values };
    const fill = (name: string, match: string | null) => { if (!next[name] && match) { next[name] = match; found += 1; } };
    for (const link of leagues) {
      fill(`numbers-${link.id}`, channels?.find((channel) => rosterChannelLeague(channel.name) === leagueShortLabel(link.code))?.id ?? null);
    }
    fill("cars-channel", channels?.find((channel) => isCarChannelName(channel.name))?.id ?? null);
    if (!roles) {
      setValues(next);
      setMatchNote(found ? `${found} Kanäle zugeordnet – bitte prüfen und dann speichern.` : "Nichts Passendes gefunden.");
      return;
    }
    for (const link of appRoles) fill(`app-${link.role}`, matchAppRole(link.role as Role, roles));
    for (const link of leagues) fill(`league-${link.id}`, matchLeagueRole(link.code, roles));
    for (const link of teams) fill(`team-${link.id}`, matchTeamRole({ name: link.label, shortName: link.shortName }, roles));
    setValues(next);
    setMatchNote(found ? `${found} Rollen und Kanäle anhand des Namens zugeordnet – bitte prüfen und dann „Rollen speichern“.` : "Keine weiteren passenden Rollen gefunden.");
  }

  const summary = lastRun?.summary;
  const when = lastRun?.finishedAt
    ? new Intl.DateTimeFormat("de-DE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" }).format(new Date(lastRun.finishedAt))
    : null;
  const counts = summary ? [
    summary.accountsCreated ? `${summary.accountsCreated} neue Konten` : null,
    summary.created ? `${summary.created} neue Fahrer` : null,
    summary.rolesChanged ? `${summary.rolesChanged} Rollen` : null,
    summary.principalsChanged ? `${summary.principalsChanged} Teamchefs` : null,
    summary.rosterChanged ? `${summary.rosterChanged} aus Fahrernummer-Listen` : null,
    summary.avatarsUpdated ? `${summary.avatarsUpdated} Profilbilder` : null,
    summary.carsUpdated?.length ? `${summary.carsUpdated.length} Autobilder` : null,
    `${summary.assigned} zugeordnet`, `${summary.removed} entfernt`, `${summary.renamed} Namen`,
  ].filter(Boolean).join(" · ") : "";

  return (
    <section className="surface-panel min-w-0 p-4 sm:p-6" aria-labelledby="discord-sync-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">Automatisch</p>
          <h2 id="discord-sync-title" className="mt-1 text-xl font-black uppercase text-white">Discord-Abgleich</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
            Discord bestimmt Konten, Fahrer, Liga, Team und App-Rollen. Wer auf Discord z. B. <strong className="text-slate-200">F2</strong> und <strong className="text-slate-200">Ferrari</strong> hat, wird bei seiner Anmeldung mit Discord automatisch als Fahrer angelegt – mit Liga und Team. Wer sich nie in der App anmeldet, wird nicht angelegt. Wird eine Rolle entfernt, verschwindet sie auch hier. Der Abgleich läuft alle paar Minuten automatisch.
          </p>
        </div>
        <form action={sync}>
          <button type="submit" disabled={syncing} className="wizard-primary-button">
            <RefreshCw size={16} className={syncing ? "animate-spin" : ""} /> {syncing ? "Gleicht ab …" : "Jetzt abgleichen"}
          </button>
        </form>
      </div>
      <div className="mt-3"><FormMessage state={syncState} /></div>

      {summary ? (
        <div className="mt-4 rounded-md border border-slate-800 bg-black/20 p-3 text-sm">
          <p className="text-slate-300">
            Letzter Abgleich{when ? ` ${when}` : ""}:{" "}
            {summary.error ? <span className="font-bold text-red-300">fehlgeschlagen</span> : <span className="font-bold text-white">{counts}</span>}
            <span className="text-slate-500"> · {summary.members} Discord-Mitglieder, {summary.linkedUsers} mit App-Konto</span>
          </p>
          {summary.rosterRead ? (
            <p className="mt-2 text-slate-400">
              Fahrernummer-Listen: {summary.rosterRead.entries} Einträge aus {summary.rosterRead.channels.length}{" "}
              {summary.rosterRead.channels.length === 1 ? "Kanal" : "Kanälen"}
              {summary.rosterRead.channels.length ? ` (${summary.rosterRead.channels.join(", ")})` : ""}
            </p>
          ) : null}
          {summary.carChannel !== undefined ? (
            <p className="mt-1 text-slate-400">
              Autobilder: {summary.carChannel ? `#${summary.carChannel}` : "kein Kanal gefunden"}
              {summary.carsUpdated?.length ? ` – neu: ${summary.carsUpdated.join(", ")}` : ""}
            </p>
          ) : null}
          {summary.roster?.length ? (
            <details className="mt-2">
              <summary className="cursor-pointer text-sky-200">{summary.roster.length} Änderungen aus den Fahrernummer-Listen</summary>
              <ul className="mt-2 space-y-1 text-slate-400">
                {summary.roster.map((change, index) => <li key={index}><strong className="text-slate-200">{change.discordName}</strong> {change.message}</li>)}
              </ul>
            </details>
          ) : null}
          {summary.issues.length ? (
            <details className="mt-2">
              <summary className="cursor-pointer text-amber-200">{summary.issues.length} Hinweise anzeigen</summary>
              <ul className="mt-2 space-y-1 text-slate-400">
                {summary.issues.map((issue, index) => <li key={index}><strong className="text-slate-200">{issue.discordName}</strong> {issue.message}</li>)}
              </ul>
            </details>
          ) : null}
        </div>
      ) : null}

      <form action={save} className="mt-5 space-y-6">
        {!roles && !channels ? <p className="text-sm text-amber-200">Discord-Rollen konnten nicht geladen werden – du kannst die Rollen-IDs auch direkt eintragen (Discord → Rolle → Rechtsklick → ID kopieren).</p> : (
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={autoMatch} className="wizard-secondary-button"><Wand2 size={16} /> Automatisch zuordnen</button>
            {matchNote ? <p role="status" className="text-sm text-slate-300">{matchNote}</p> : <p className="text-xs text-slate-500">Erkennt Rollen wie „F2“, „Ferrari“, „Tabellen“ oder „Teamchef“ am Namen.</p>}
          </div>
        )}
        <div>
          <h3 className="text-sm font-black uppercase tracking-[0.1em] text-slate-300">App-Rollen</h3>
          <p className="mt-1 text-xs text-slate-500">Wer die Discord-Rolle hat, bekommt die App-Rolle. App-Rollen ohne Discord-Rolle bleiben unverändert. Teamchef/Co-Teamchef mit einer Team-Rolle werden Chef dieses Teams.</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {appRoles.map((link) => <RoleSelect key={link.role} name={`app-${link.role}`} value={values[`app-${link.role}`] ?? ""} onChange={set(`app-${link.role}`)} roles={roles} label={link.label} />)}
          </div>
        </div>
        <div>
          <h3 className="text-sm font-black uppercase tracking-[0.1em] text-slate-300">Liga-Rollen</h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {leagues.map((link) => <RoleSelect key={link.id} name={`league-${link.id}`} value={values[`league-${link.id}`] ?? ""} onChange={set(`league-${link.id}`)} roles={roles} label={link.label} />)}
          </div>
        </div>
        <div>
          <h3 className="text-sm font-black uppercase tracking-[0.1em] text-slate-300">Fahrernummer-Kanäle</h3>
          <p className="mt-1 text-xs text-slate-500">
            Kanal mit der Liste „Nummer – @Fahrer – Flagge – EA-Name“ je Liga. Daraus kommen Fahrernummer, Nation und EA-Name.
            Ohne Auswahl sucht die App den Kanal am Namen (z. B. „f2-fahrernummer“).
          </p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {leagues.map((link) => <ChannelSelect key={link.id} name={`numbers-${link.id}`} value={values[`numbers-${link.id}`] ?? ""} onChange={set(`numbers-${link.id}`)} channels={channels} label={link.label} />)}
          </div>
        </div>
        <div>
          <h3 className="text-sm font-black uppercase tracking-[0.1em] text-slate-300">Autobilder-Kanal</h3>
          <p className="mt-1 text-xs text-slate-500">
            Pro Team eine Nachricht mit dem Teamnamen (oder der Team-Rolle) und dem Autobild als PNG, JPG oder WEBP. Ein neues Bild ersetzt das alte.
            Mehrere Bilder in einer Nachricht gehen, wenn jede Datei wie das Team heißt (z. B. „ferrari.png“). Ohne Auswahl sucht die App einen Kanal wie „team-autos“ oder „autobilder“.
          </p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <ChannelSelect name="cars-channel" value={values["cars-channel"] ?? ""} onChange={set("cars-channel")} channels={channels} label="Kanal" />
          </div>
        </div>
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-black uppercase tracking-[0.1em] text-slate-300">Team-Rollen</h3>
          </div>
          {teams.length ? (
            <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {teams.map((link) => <RoleSelect key={link.id} name={`team-${link.id}`} value={values[`team-${link.id}`] ?? ""} onChange={set(`team-${link.id}`)} roles={roles} label={link.label} />)}
            </div>
          ) : <p className="mt-2 text-sm text-slate-400">Noch keine Teams angelegt – unten mit einem Klick alle F1-Teams anlegen.</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={saving} className="wizard-primary-button"><Save size={16} /> Rollen & Kanäle speichern</button>
          <FormMessage state={saveState} />
        </div>
      </form>

      <form action={createTeams} className="mt-6 flex flex-wrap items-center gap-3 border-t border-slate-800 pt-5">
        <button type="submit" disabled={creatingTeams} className="wizard-secondary-button"><Plus size={16} /> {creatingTeams ? "Legt an …" : "Alle F1-Teams anlegen"}</button>
        <p className="text-xs text-slate-500">McLaren, Ferrari, Mercedes, Red Bull Racing, Racing Bulls, Williams, Alpine, Audi, Haas, Aston Martin, Cadillac – mit Farben und passender Discord-Rolle. Vorhandene Teams werden übersprungen.</p>
        <FormMessage state={teamsState} />
      </form>
    </section>
  );
}
