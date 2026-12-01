"use client";

import { RefreshCw, Save } from "lucide-react";
import { useLiveActionState as useActionState } from "@/components/live/useLiveActionState";
import FormMessage from "@/components/ui/FormMessage";
import {
  runDiscordSyncAction,
  saveDiscordRoleLinksAction,
  type DiscordSyncActionState,
} from "@/lib/discord/member-sync-actions";
import type { MemberSyncSummary } from "@/lib/discord/member-sync";

const initialState: DiscordSyncActionState = { status: "idle", message: "" };

type RoleOption = { id: string; name: string };
type Linkable = { id: number; label: string; discordRoleId: string | null };

function RoleSelect({ name, value, roles, label }: { name: string; value: string | null; roles: RoleOption[] | null; label: string }) {
  const known = !value || roles?.some((role) => role.id === value);
  return (
    <label className="master-label min-w-0">
      {label}
      {roles ? (
        <select name={name} defaultValue={value ?? ""} className="form-control mt-1.5 min-h-11">
          <option value="">— keine Rolle —</option>
          {!known && value ? <option value={value}>Unbekannte Rolle ({value})</option> : null}
          {roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
        </select>
      ) : (
        <input name={name} defaultValue={value ?? ""} inputMode="numeric" placeholder="Rollen-ID" className="form-control mt-1.5 min-h-11" />
      )}
    </label>
  );
}

export default function DiscordSyncPanel({
  leagues,
  teams,
  appRoles,
  roles,
  lastRun,
}: {
  leagues: Linkable[];
  teams: Linkable[];
  appRoles: Array<{ role: string; label: string; discordRoleId: string | null }>;
  roles: RoleOption[] | null;
  lastRun: { finishedAt: string | null; summary: MemberSyncSummary | null } | null;
}) {
  const [saveState, save, saving] = useActionState(saveDiscordRoleLinksAction, initialState);
  const [syncState, sync, syncing] = useActionState(runDiscordSyncAction, initialState);
  const summary = lastRun?.summary;
  const when = lastRun?.finishedAt
    ? new Intl.DateTimeFormat("de-DE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" }).format(new Date(lastRun.finishedAt))
    : null;

  return (
    <section className="surface-panel min-w-0 p-4 sm:p-6" aria-labelledby="discord-sync-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">Automatisch</p>
          <h2 id="discord-sync-title" className="mt-1 text-xl font-black uppercase text-white">Discord-Abgleich</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
            Discord bestimmt die App-Rollen (Inhaber, Tabellen, Teamchef …). Wer auf Discord eine <strong className="text-slate-200">Liga-Rolle</strong> (z. B. F3) und eine <strong className="text-slate-200">Team-Rolle</strong> (z. B. Ferrari) hat, wird automatisch diesem Team in dieser Liga zugeordnet. Wird die Rolle entfernt, wird auch die Zuordnung entfernt. Namen und Profilbilder kommen ebenfalls aus Discord (Server-Spitzname). Wer sich mit Discord einloggt und eine Liga-Rolle hat, bekommt sofort automatisch ein Fahrerprofil. Der Abgleich läuft außerdem alle paar Minuten, während die App genutzt wird.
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
            {summary.error ? <span className="font-bold text-red-300">fehlgeschlagen</span>
              : <span className="font-bold text-white">{summary.created ? `${summary.created} neue Fahrer · ` : ""}{summary.rolesChanged ? `${summary.rolesChanged} Rollen · ` : ""}{summary.assigned} zugeordnet · {summary.removed} entfernt · {summary.renamed} Namen</span>}
            <span className="text-slate-500"> · {summary.members} Discord-Mitglieder, {summary.linkedUsers} mit App-Konto</span>
          </p>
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

      <form action={save} className="mt-5 space-y-5">
        {!roles ? <p className="text-sm text-amber-200">Discord-Rollen konnten nicht geladen werden – du kannst die Rollen-IDs auch direkt eintragen (Discord → Rolle → Rechtsklick → ID kopieren).</p> : null}
        <div>
          <h3 className="text-sm font-black uppercase tracking-[0.1em] text-slate-300">App-Rollen</h3>
          <p className="mt-1 text-xs text-slate-500">Wer die Discord-Rolle hat, bekommt die App-Rolle – wird sie entfernt, verschwindet sie auch in der App. App-Rollen ohne Discord-Rolle bleiben unverändert. Teamchef/Co-Teamchef mit einer Team-Rolle werden automatisch als Chef dieses Teams eingetragen.</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {appRoles.map((role) => <RoleSelect key={role.role} name={`app-${role.role}`} value={role.discordRoleId} roles={roles} label={role.label} />)}
          </div>
        </div>
        <div>
          <h3 className="text-sm font-black uppercase tracking-[0.1em] text-slate-300">Liga-Rollen</h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {leagues.map((league) => <RoleSelect key={league.id} name={`league-${league.id}`} value={league.discordRoleId} roles={roles} label={league.label} />)}
          </div>
        </div>
        <div>
          <h3 className="text-sm font-black uppercase tracking-[0.1em] text-slate-300">Team-Rollen</h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {teams.map((team) => <RoleSelect key={team.id} name={`team-${team.id}`} value={team.discordRoleId} roles={roles} label={team.label} />)}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={saving} className="wizard-secondary-button"><Save size={16} /> Rollen speichern</button>
          <FormMessage state={saveState} />
        </div>
      </form>
    </section>
  );
}
